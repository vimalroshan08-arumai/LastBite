import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { StorageService } from '../storage/storage.service';

@ApiTags('health')
@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
  ) {}

  @Get('health')
  health() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  async ready() {
    const dependencies: Record<string, 'ok' | 'unavailable'> = {
      postgres: 'unavailable',
      redis: 'unavailable',
      objectStorage: 'unavailable',
    };
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dependencies.postgres = 'ok';
    } catch {
      throw new ServiceUnavailableException({
        message: 'Readiness check failed.',
        dependencies,
      });
    }
    try {
      await this.redis.ping();
      dependencies.redis = 'ok';
    } catch {
      throw new ServiceUnavailableException({
        message: 'Readiness check failed.',
        dependencies,
      });
    }
    try {
      dependencies.objectStorage = await this.storage.ready() ? 'ok' : 'unavailable';
      if (dependencies.objectStorage !== 'ok') {
        throw new ServiceUnavailableException('Supabase Storage unavailable (code=BucketNotFound).');
      }
    } catch (error) {
      throw new ServiceUnavailableException({
        message: 'Readiness check failed.',
        dependencies,
        objectStorageError: error instanceof ServiceUnavailableException
          ? error.message
          : 'Supabase Storage unavailable.',
      });
    }
    return { status: 'ready', dependencies };
  }
}
