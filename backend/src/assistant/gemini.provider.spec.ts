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
