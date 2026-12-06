export type AiProviderPart = {
  text?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};

export type AiProviderContent = { role: 'user' | 'model'; parts: AiProviderPart[] };

export type AiProviderResponse = {
  candidates?: Array<{ content?: { role?: string; parts?: AiProviderPart[] } }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
};

export interface AiProvider {
  generate(contents: AiProviderContent[], systemInstruction: string): Promise<AiProviderResponse>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');
