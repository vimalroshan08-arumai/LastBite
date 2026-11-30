import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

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

    response.status(status).json({
      success: false,
      message: Array.isArray(message) ? 'Validation failed.' : message,
      data: null,
      errors: Array.isArray(message) ? message : undefined,
      statusCode: status,
      path: request.path,
    });
  }
}
