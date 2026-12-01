import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis(config.getOrThrow<string>('REDIS_URL'), {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
    });
  }

  async onModuleInit() {
    try {
      await this.client.connect();
    } catch (error) {
      throw new ServiceUnavailableException('Redis connection is unavailable.', {
        cause: error,
      });
    }
  }

  async ping() {
    return this.client.ping();
  }

  async acquireLock(key: string, value: string, ttlMs: number) {
    return this.client.set(key, value, 'PX', ttlMs, 'NX');
  }

  async releaseLock(key: string, value: string) {
    await this.client.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      key,
      value,
    );
  }

  async incrementWithExpiry(key: string, ttlSeconds: number) {
    const result = await this.client.eval(
      "local count = redis.call('INCR', KEYS[1]); if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return count",
      1,
      key,
      ttlSeconds,
    );
    return Number(result);
  }

  get connectionStatus() {
    return this.client.status;
  }

  async onModuleDestroy() {
    if (this.client.status !== 'end') await this.client.quit();
  }
}
