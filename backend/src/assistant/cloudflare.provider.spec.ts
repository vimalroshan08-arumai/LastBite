import { Logger } from '@nestjs/common';
import { CloudflareProvider } from './cloudflare.provider';

describe('CloudflareProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('requires both server-only Cloudflare credentials without making a request', async () => {
    const fetch = jest.spyOn(global, 'fetch');
    const config = { get: jest.fn((key: string) => key === 'CLOUDFLARE_ACCOUNT_ID' ? 'account-id' : undefined) };
    const provider = new CloudflareProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toThrow('The LastBite assistant is not configured yet.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends Cloudflare OpenAI-compatible messages and preserves tool call IDs and results', async () => {
    const configValues: Record<string, string> = {
      CLOUDFLARE_ACCOUNT_ID: 'account-id',
      CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
    };
    const config = { get: jest.fn((key: string, fallback?: string) => configValues[key] ?? fallback) };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'call-123',
              function: { name: 'search_public_listings', arguments: '{"query":"bread"}' },
            }],
          },
        }],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      }),
    } as Response);
    const provider = new CloudflareProvider(config as never);

    const result = await provider.generate([
      { role: 'user', parts: [{ text: 'Find bread' }] },
      {
        role: 'model',
        parts: [{
          functionCall: { id: 'call-previous', name: 'search_public_listings', args: { query: 'bread' } },
        }],
      },
      {
        role: 'user',
        parts: [{
          functionResponse: {
            id: 'call-previous',
            name: 'search_public_listings',
            response: { result: { items: ['listing-1'] } },
          },
        }],
      },
    ], 'Use LastBite tools.');

    expect(fetch).toHaveBeenCalledWith(
      'https://api.cloudflare.com/client/v4/accounts/account-id/ai/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-cloudflare-token',
        },
      }),
    );
    const requestBody = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(requestBody.model).toBe('@cf/zai-org/glm-4.7-flash');
    expect(requestBody.messages).toEqual([
      { role: 'system', content: 'Use LastBite tools.' },
      { role: 'user', content: 'Find bread' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: 'call-previous',
          type: 'function',
          function: { name: 'search_public_listings', arguments: '{"query":"bread"}' },
        }],
      },
      {
        role: 'tool',
        tool_call_id: 'call-previous',
        name: 'search_public_listings',
        content: '{"result":{"items":["listing-1"]}}',
      },
    ]);
    expect(result).toEqual({
      candidates: [{
        content: {
          role: 'model',
          parts: [{
            functionCall: { id: 'call-123', name: 'search_public_listings', args: { query: 'bread' } },
          }],
        },
      }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4, totalTokenCount: 14 },
    });
  });

  it.each([429, 503])('returns a temporary-unavailable response for HTTP %s without retrying', async (status) => {
    const secret = 'private-cloudflare-token';
    const config = {
      get: jest.fn((key: string, fallback?: string) => ({
        CLOUDFLARE_ACCOUNT_ID: 'account-id',
        CLOUDFLARE_API_TOKEN: secret,
      })[key] ?? fallback),
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status,
      json: async () => ({
        success: false,
        errors: [{ code: 1234, message: `Capacity unavailable for ${secret}` }],
      }),
    } as Response);
    const logWarning = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const provider = new CloudflareProvider(config as never);

    await expect(provider.generate([{ role: 'user', parts: [{ text: 'Help' }] }], 'system'))
      .rejects.toThrow('The LastBite assistant is temporarily unavailable.');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(logWarning.mock.calls.flat().join(' ')).toContain(`HTTP ${status} (1234)`);
    expect(logWarning.mock.calls.flat().join(' ')).not.toContain(secret);
  });
});
