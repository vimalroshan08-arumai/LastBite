import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiProvider, AiProviderContent, AiProviderPart, AiProviderResponse } from './ai-provider';
import { TOOL_DECLARATIONS } from './gemini.provider';

const UNAVAILABLE_MESSAGE = 'The LastBite assistant is temporarily unavailable. Please try again.';

type JsonSchema = { type?: string; properties?: Record<string, JsonSchema>; items?: JsonSchema; required?: string[]; enum?: unknown[] };

function openAiSchema(schema: JsonSchema): Record<string, unknown> {
  return {
    ...schema,
    ...(schema.type ? { type: schema.type.toLowerCase() } : {}),
    ...(schema.properties ? {
      properties: Object.fromEntries(Object.entries(schema.properties).map(([key, value]) => [key, openAiSchema(value)])),
    } : {}),
    ...(schema.items ? { items: openAiSchema(schema.items) } : {}),
  };
}

function sanitizeProviderDiagnostic(message: string, apiToken: string): string {
  return message
    .replaceAll(apiToken, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, 400);
}

function toCloudflareMessages(contents: AiProviderContent[]) {
  const messages: Array<Record<string, unknown>> = [];
  for (const item of contents) {
    if (item.role === 'model') {
      const text = item.parts.map((part) => part.text || '').filter(Boolean).join('\n');
      const toolCalls = item.parts.filter((part) => part.functionCall).map((part) => ({
        id: part.functionCall!.id,
        type: 'function',
        function: { name: part.functionCall!.name, arguments: JSON.stringify(part.functionCall!.args || {}) },
      }));
      if (text || toolCalls.length) {
        messages.push({ role: 'assistant', content: text || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) });
      }
      continue;
    }
    for (const part of item.parts) {
      if (part.functionResponse) {
        messages.push({
          role: 'tool',
          tool_call_id: part.functionResponse.id,
          name: part.functionResponse.name,
          content: JSON.stringify(part.functionResponse.response),
        });
      } else if (part.text) {
        messages.push({ role: 'user', content: part.text });
      }
    }
  }
  return messages;
}

@Injectable()
export class CloudflareProvider implements AiProvider {
  private readonly logger = new Logger(CloudflareProvider.name);

  constructor(private readonly config: ConfigService) {}

  async generate(contents: AiProviderContent[], systemInstruction: string): Promise<AiProviderResponse> {
    const accountId = this.config.get<string>('CLOUDFLARE_ACCOUNT_ID')?.trim();
    const apiToken = this.config.get<string>('CLOUDFLARE_API_TOKEN')?.trim();
    if (!accountId || !apiToken) {
      throw new ServiceUnavailableException('The LastBite assistant is not configured yet.');
    }
    const model = this.config.get<string>('AI_MODEL', '@cf/zai-org/glm-4.7-flash');
    const maxTokens = Math.max(64, Math.min(2048, Number(this.config.get('AI_MAX_TOKENS') || 512)));
    try {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiToken}` },
          body: JSON.stringify({
            model,
            messages: [{ role: 'system', content: systemInstruction }, ...toCloudflareMessages(contents)],
            tools: TOOL_DECLARATIONS[0].functionDeclarations.map((tool) => ({
              type: 'function',
              function: {
                name: tool.name,
                description: tool.description,
                parameters: openAiSchema(tool.parameters as JsonSchema),
              },
            })),
            tool_choice: 'auto',
            max_tokens: maxTokens,
          }),
          signal: AbortSignal.timeout(25_000),
        },
      );
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => undefined);
        const error = typeof payload === 'object' && payload !== null && 'error' in payload
          ? payload.error
          : undefined;
        const errors = typeof payload === 'object' && payload !== null && 'errors' in payload
          && Array.isArray(payload.errors)
          ? payload.errors
          : [];
        const providerError = typeof error === 'object' && error !== null
          ? error
          : errors.find((item: unknown) => typeof item === 'object' && item !== null);
        const message = typeof providerError === 'object' && providerError !== null
          && 'message' in providerError && typeof providerError.message === 'string'
          ? sanitizeProviderDiagnostic(providerError.message, apiToken)
          : undefined;
        const code = typeof providerError === 'object' && providerError !== null
          && 'code' in providerError && (typeof providerError.code === 'string' || typeof providerError.code === 'number')
          ? String(providerError.code).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
          : undefined;
        this.logger.warn(`Cloudflare Workers AI returned HTTP ${response.status}`
          + (code ? ` (${code})` : '')
          + (message ? `: ${message}` : ''));
        throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
      }
      const result = await response.json() as {
        choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      const message = result.choices?.[0]?.message;
      const parts: AiProviderPart[] = [];
      if (message?.content) parts.push({ text: message.content });
      for (const tool of message?.tool_calls || []) {
        let args: Record<string, unknown>;
        try {
          const parsed: unknown = JSON.parse(tool.function.arguments || '{}');
          if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Invalid tool arguments');
          args = parsed as Record<string, unknown>;
        } catch {
          this.logger.warn('Cloudflare Workers AI returned invalid tool arguments.');
          throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
        }
        parts.push({ functionCall: { id: tool.id, name: tool.function.name, args } });
      }
      return {
        candidates: [{ content: { role: 'model', parts } }],
        usageMetadata: {
          promptTokenCount: result.usage?.prompt_tokens,
          candidatesTokenCount: result.usage?.completion_tokens,
          totalTokenCount: result.usage?.total_tokens,
        },
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.error(`Cloudflare Workers AI request failed (${error instanceof Error ? error.name : 'UnknownError'}).`);
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
  }
}
