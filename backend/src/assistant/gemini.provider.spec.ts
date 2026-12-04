import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { GeminiProvider } from './gemini.provider';

describe('GeminiProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports a clear configuration error when the server key is missing', async () => {
    const fetch = jest.spyOn(global, 'fetch');
    const config = { get: jest.fn((key: string) => key === 'AI_MODEL' ? 'gemini-3.5-flash-lite' : undefined) };
    const provider = new GeminiProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toThrow('The LastBite assistant is not configured yet.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends the configured chat to Gemini and returns its response', async () => {
    const configValues: Record<string, string> = {
      GEMINI_API_KEY: 'test-gemini-key',
      AI_MODEL: 'gemini-3.5-flash-lite',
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
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': 'test-gemini-key' },
        body: expect.stringContaining('"systemInstruction"'),
      }),
    );
    const requestBody = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(requestBody.generationConfig).toEqual({ maxOutputTokens: 512 });
  });

  it('logs sanitized Google API diagnostics without exposing them to callers', async () => {
    const secret = 'private-test-key';
    const configValues: Record<string, string> = {
      GEMINI_API_KEY: secret,
      AI_MODEL: 'gemini-3.5-flash-lite',
    };
    const config = {
      get: jest.fn((key: string, fallback?: string) => configValues[key] ?? fallback),
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          status: 'INVALID_ARGUMENT',
          message: `The key ${secret} cannot access this model.`,
        },
      }),
    } as Response);
    const logWarning = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const provider = new GeminiProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toThrow('The LastBite assistant is temporarily unavailable.');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': secret,
    });
    const loggedDiagnostics = logWarning.mock.calls.flat().join(' ');
    expect(loggedDiagnostics).toContain('HTTP 400 (INVALID_ARGUMENT)');
    expect(loggedDiagnostics).toContain('cannot access this model');
    expect(loggedDiagnostics).not.toContain(secret);
  });

  it('redacts credentials from network failure logs', async () => {
    const secret = 'private-test-key';
    const config = {
      get: jest.fn((key: string, fallback?: string) => ({
        GEMINI_API_KEY: secret,
        AI_MODEL: 'gemini-3.5-flash-lite',
      })[key] ?? fallback),
    };
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error(`fetch failed: ${secret}`));
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const provider = new GeminiProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(logError).toHaveBeenCalledWith('Gemini request failed (Error).');
    expect(logError.mock.calls.flat().join(' ')).not.toContain(secret);
  });
});
