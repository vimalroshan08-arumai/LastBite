import { ServiceUnavailableException } from '@nestjs/common';
import { GeminiProvider } from './gemini.provider';

describe('GeminiProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports a clear configuration error when the server key is missing', async () => {
    const fetch = jest.spyOn(global, 'fetch');
    const config = { get: jest.fn((key: string) => key === 'AI_MODEL' ? 'gemini-2.5-flash' : undefined) };
    const provider = new GeminiProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toThrow('The LastBite assistant is not configured yet.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends the configured chat to Gemini and returns its response', async () => {
    const configValues: Record<string, string> = {
      GEMINI_API_KEY: 'test-gemini-key',
      AI_MODEL: 'gemini-2.5-flash',
    };
    const config = {
      get: jest.fn((key: string, fallback?: string) => configValues[key] ?? fallback),
    };
    const providerResponse = {
      candidates: [{ content: { role: 'model', parts: [{ text: 'Browse active listings.' }] } }],
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => providerResponse,
    } as Response);
    const provider = new GeminiProvider(config as never);
    const contents = [{ role: 'user' as const, parts: [{ text: 'Find food' }] }];

    await expect(provider.generate(contents, 'Only use LastBite knowledge.'))
      .resolves.toEqual(providerResponse);

    expect(fetch).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': 'test-gemini-key' },
        body: expect.stringContaining('"systemInstruction"'),
      }),
    );
  });

  it('does not expose provider errors or the API key to callers', async () => {
    const secret = 'private-test-key';
    const configValues: Record<string, string> = {
      GEMINI_API_KEY: secret,
      AI_MODEL: 'gemini-2.5-flash',
    };
    const config = {
      get: jest.fn((key: string, fallback?: string) => configValues[key] ?? fallback),
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      text: async () => 'provider response containing private details',
    } as Response);
    const provider = new GeminiProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': secret,
    });
    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toThrow('temporarily unavailable');
  });
});
