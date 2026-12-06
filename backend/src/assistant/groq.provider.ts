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

function sanitizeProviderDiagnostic(message: string, apiKey: string): string {
  return message
    .replaceAll(apiKey, '[redacted]')
    .replace(/gsk_[0-9A-Za-z]{20,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, 400);
}

function toGroqMessages(contents: AiProviderContent[]) {
  const messages: Array<Record<string, unknown>> = [];
  for (const item of contents) {
    if (item.role === 'model') {
      const text = item.parts.map((part) => part.text || '').filter(Boolean).join('\n');
      const toolCalls = item.parts.filter((part) => part.functionCall).map((part) => ({
        id: part.functionCall!.id,
        type: 'function',
        function: { name: part.functionCall!.name, arguments: JSON.stringify(part.functionCall!.args || {}) },
      }));
      if (text || toolCalls.length) messages.push({ role: 'assistant', content: text || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) });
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
export class GroqProvider implements AiProvider {
  private readonly logger = new Logger(GroqProvider.name);

  constructor(private readonly config: ConfigService) {}

  async generate(contents: AiProviderContent[], systemInstruction: string): Promise<AiProviderResponse> {
    const apiKey = this.config.get<string>('GROQ_API_KEY')?.trim();
    if (!apiKey) throw new ServiceUnavailableException('The LastBite assistant is not configured yet.');
    const model = this.config.get<string>('AI_MODEL', 'llama-3.3-70b-versatile');
    const maxTokens = Math.max(64, Math.min(2048, Number(this.config.get('AI_MAX_TOKENS') || 512)));
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: systemInstruction }, ...toGroqMessages(contents)],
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
      });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => undefined);
        const error = typeof payload === 'object' && payload !== null && 'error' in payload ? payload.error : undefined;
        const message = typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
          ? sanitizeProviderDiagnostic(error.message, apiKey)
          : undefined;
        const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
          ? error.code.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
          : undefined;
        this.logger.warn(`Groq API returned HTTP ${response.status}` + (code ? ` (${code})` : '') + (message ? `: ${message}` : ''));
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
          this.logger.warn('Groq returned invalid tool arguments.');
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
      this.logger.error(`Groq request failed (${error instanceof Error ? error.name : 'UnknownError'}).`);
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
  }
}
