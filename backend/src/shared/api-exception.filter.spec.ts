import { ArgumentsHost, ServiceUnavailableException } from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter';

describe('ApiExceptionFilter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('preserves safe dependency statuses for readiness failures', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const request = { path: '/ready', method: 'GET' };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;
    const dependencies = {
      postgres: 'ok',
      redis: 'unavailable',
      objectStorage: 'unavailable',
      connectionString: 'must-not-leak',
    };

    new ApiExceptionFilter().catch(
      new ServiceUnavailableException({
        message: 'Readiness check failed.',
        dependencies,
        objectStorageError: 'Supabase Storage unavailable (code=InvalidApiKeyFormat).',
      }),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      message: 'Readiness check failed.',
      data: {
        dependencies: {
          postgres: 'ok',
          redis: 'unavailable',
          objectStorage: 'unavailable',
        },
        objectStorageError: 'Supabase Storage unavailable (code=InvalidApiKeyFormat).',
      },
    }));
  });
});
