import { ForbiddenException } from '@nestjs/common';
import { DemoAuthGuard, isLocalDemoAuthAllowed } from './demo-auth.guard';

function makeRequest(overrides: Record<string, unknown> = {}) {
  return {
    hostname: 'localhost',
    headers: { origin: 'http://localhost:5173' },
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as never;
}

function makeConfig(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    NODE_ENV: 'development',
    ENABLE_DEMO_AUTH: 'true',
    DEMO_AUTH_ALLOWED_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173',
    ...overrides,
  };
  return { get: (key: string) => values[key] };
}

describe('DemoAuthGuard', () => {
  it('allows an enabled development request from an allowlisted loopback origin', () => {
    expect(isLocalDemoAuthAllowed(makeConfig(), makeRequest())).toBe(true);
    expect(isLocalDemoAuthAllowed(
      makeConfig(),
      makeRequest({
        hostname: '127.0.0.1',
        headers: { origin: 'http://127.0.0.1:5173' },
        socket: { remoteAddress: '::ffff:127.0.0.1' },
      }),
    )).toBe(true);
  });

  it.each([
    ['production', makeConfig({ NODE_ENV: 'production' }), makeRequest()],
    ['staging', makeConfig({ NODE_ENV: 'staging' }), makeRequest()],
    ['feature disabled', makeConfig({ ENABLE_DEMO_AUTH: 'false' }), makeRequest()],
    ['deployed host', makeConfig(), makeRequest({ hostname: 'lastbite.vercel.app' })],
    ['remote client', makeConfig(), makeRequest({ socket: { remoteAddress: '192.168.1.9' } })],
    ['unlisted origin', makeConfig(), makeRequest({ headers: { origin: 'https://lastbite.vercel.app' } })],
    ['missing origin', makeConfig(), makeRequest({ headers: {} })],
  ])('denies %s', (_case, config, request) => {
    expect(isLocalDemoAuthAllowed(config, request)).toBe(false);
  });

  it('returns a forbidden response when the guard denies the request', () => {
    const guard = new DemoAuthGuard(makeConfig({ NODE_ENV: 'production' }) as never);
    const context = {
      switchToHttp: () => ({ getRequest: () => makeRequest() }),
    } as never;
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
