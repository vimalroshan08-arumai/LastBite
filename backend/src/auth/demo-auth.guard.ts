import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

function isLoopbackAddress(address: string | undefined) {
  const normalized = address?.toLowerCase().replace(/^::ffff:/, '');
  return normalized === '127.0.0.1' || normalized === '::1';
}

export function isLocalDemoAuthAllowed(
  config: Pick<ConfigService, 'get'>,
  request: Pick<Request, 'hostname' | 'headers' | 'socket'>,
) {
  if (
    config.get<string>('NODE_ENV') !== 'development'
    || config.get<string>('ENABLE_DEMO_AUTH') !== 'true'
    || !LOCAL_HOSTS.has(request.hostname.toLowerCase())
    || !isLoopbackAddress(request.socket.remoteAddress)
  ) {
    return false;
  }

  const origin = request.headers.origin;
  if (typeof origin !== 'string') return false;

  const allowedOrigins = (config.get<string>('DEMO_AUTH_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return allowedOrigins.includes(origin);
}

@Injectable()
export class DemoAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (!isLocalDemoAuthAllowed(this.config, request)) {
      throw new ForbiddenException('Local demo authentication is disabled.');
    }
    return true;
  }
}
