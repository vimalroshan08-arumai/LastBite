import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../redis/redis.service';
import { ReservationsService } from './reservations.service';

@Injectable()
export class ReservationExpiryService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly redis: RedisService,
    private readonly reservations: ReservationsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.expire();
    }, 30_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async expire() {
    const lockKey = 'lastbite:jobs:reservation-expiry';
    const lockValue = randomUUID();
    try {
      const acquired = await this.redis.acquireLock(lockKey, lockValue, 25_000);
      if (!acquired) return;
      await this.reservations.expireDueReservations();
    } catch (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'job.reservation-expiry.failed',
        error: error instanceof Error ? error.message : String(error),
      }));
    } finally {
      try {
        await this.redis.releaseLock(lockKey, lockValue);
      } catch (error) {
        console.error(JSON.stringify({
          level: 'error',
          event: 'job.reservation-expiry.lock-release-failed',
          error: error instanceof Error ? error.message : String(error),
        }));
      }
    }
  }
}
