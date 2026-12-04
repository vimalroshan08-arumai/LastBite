import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const READINESS_DEPENDENCIES = ['postgres', 'redis', 'objectStorage'] as const;

type ReadinessState = 'ok' | 'unavailable';

function safeReadinessData(details: unknown) {
  if (typeof details !== 'object' || details === null || !('dependencies' in details)) return null;
  const dependencies = details.dependencies;
  if (typeof dependencies !== 'object' || dependencies === null) return null;

  const safeDependencies: Record<string, ReadinessState> = {};
  for (const name of READINESS_DEPENDENCIES) {
    const state = (dependencies as Record<string, unknown>)[name];
    if (state !== 'ok' && state !== 'unavailable') return null;
    safeDependencies[name] = state;
  }
  const safeData: { dependencies: Record<string, ReadinessState>; objectStorageError?: string } = {
    dependencies: safeDependencies,
  };
  const objectStorageError = (details as Record<string, unknown>).objectStorageError;
  if (
    typeof objectStorageError === 'string'
    && /^Supabase Storage unavailable(?: \(code=[a-zA-Z0-9_-]{1,40}\))?\.$/.test(objectStorageError)
  ) {
    safeData.objectStorageError = objectStorageError;
  }
  return safeData;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const status = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const details = exception instanceof HttpException
      ? exception.getResponse()
      : 'An unexpected error occurred.';
    const message = typeof details === 'string'
      ? details
      : typeof details === 'object' && details !== null && 'message' in details
        ? (details as { message: string | string[] }).message
        : 'An unexpected error occurred.';

    if (status >= 500) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'http.exception',
        path: request.path,
        method: request.method,
        statusCode: status,
        error: exception instanceof Error ? exception.message : String(exception),
      }));
    }

    const readinessData = status === HttpStatus.SERVICE_UNAVAILABLE
      && request.method === 'GET'
      && request.path === '/ready'
      ? safeReadinessData(details)
      : null;

    response.status(status).json({
      success: false,
      message: Array.isArray(message) ? 'Validation failed.' : message,
      data: readinessData,
      errors: Array.isArray(message) ? message : undefined,
      statusCode: status,
      path: request.path,
    });
  }
}
