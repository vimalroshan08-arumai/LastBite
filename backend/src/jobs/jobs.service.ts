import { ConflictException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue, Worker } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { StorageService } from '../storage/storage.service';
import { ListingsService } from '../listings/listings.service';
import { ReservationsService } from '../reservations/reservations.service';

const QUEUE = 'lastbite-background';
const SCHEDULED_JOBS_LOCK = 'lastbite:scheduled-jobs';
const SCHEDULED_JOBS_LOCK_TTL_MS = 10 * 60_000;

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly connection: {
    host: string;
    port: number;
    username?: string;
    password?: string;
    db?: number;
    tls?: Record<string, never>;
    maxRetriesPerRequest: null;
  };
  private readonly queue?: Queue;
  private worker?: Worker;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
    private readonly listings: ListingsService,
    private readonly reservations: ReservationsService,
  ) {
    const url = new URL(config.getOrThrow<string>('REDIS_URL'));
    this.connection = {
      host: url.hostname,
      port: Number(url.port || 6379),
      ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
      ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
      ...(url.pathname.length > 1 ? { db: Number(url.pathname.slice(1)) } : {}),
      ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
      maxRetriesPerRequest: null,
    };
    if (config.get<string>('RUN_BACKGROUND_WORKER') !== 'false') {
      this.queue = new Queue(QUEUE, {
        connection: this.connection,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 1_000 },
          removeOnComplete: 1_000,
          removeOnFail: 1_000,
        },
      });
    }
  }

  async onModuleInit() {
    if (!this.queue) return;
    this.worker = new Worker(QUEUE, (job) => this.process(job), {
      connection: this.connection,
      concurrency: 4,
    });
    this.worker.on('failed', (job, error) => {
      console.error(JSON.stringify({
        level: 'error',
        event: 'job.failed',
        name: job?.name,
        jobId: job?.id,
        error: error.message,
      }));
    });
    this.worker.on('error', (error) => {
      console.error(JSON.stringify({
        level: 'error',
        event: 'job.worker.error',
        error: error.message,
      }));
    });
    await Promise.all([
      this.schedule('expire-reservations', 30_000),
      this.schedule('expire-listings', 60_000),
      this.schedule('pickup-reminders', 300_000),
      this.schedule('cleanup-unused-images', 86_400_000),
    ]);
  }

  async onModuleDestroy() {
    await Promise.all([
      this.worker?.close(),
      this.queue?.close(),
    ]);
  }

  async runScheduledTasks() {
    const lockValue = randomUUID();
    const acquired = await this.redis.acquireLock(
      SCHEDULED_JOBS_LOCK,
      lockValue,
      SCHEDULED_JOBS_LOCK_TTL_MS,
    );
    if (acquired !== 'OK') throw new ConflictException('Scheduled jobs are already running.');

    try {
      const expiredReservations = await this.reservations.expireDueReservations();
      const expiredListings = await this.listings.expireDueListings();
      const remindersCreated = await this.reservations.sendPickupReminders();
      return { expiredReservations, expiredListings, remindersCreated };
    } finally {
      await this.redis.releaseLock(SCHEDULED_JOBS_LOCK, lockValue);
    }
  }

  private async schedule(name: string, every: number) {
    await this.queue?.add(name, {}, {
      repeat: { every },
      jobId: `repeat-${name}`,
    });
  }

  private async process(job: Job) {
    switch (job.name) {
      case 'expire-reservations': {
        const count = await this.reservations.expireDueReservations();
        return { expiredReservations: count };
      }
      case 'expire-listings': {
        const count = await this.listings.expireDueListings();
        return { expiredListings: count };
      }
      case 'pickup-reminders':
        return { remindersCreated: await this.reservations.sendPickupReminders() };
      case 'cleanup-unused-images':
        return { imagesDeleted: await this.cleanupUnusedImages() };
      default:
        throw new Error(`Unknown background job: ${job.name}`);
    }
  }

  private async cleanupUnusedImages() {
    const keys = await this.storage.listExpiredImageKeys(new Date(Date.now() - 24 * 60 * 60_000));
    if (!keys.length) return 0;
    const attached = await this.prisma.listingImage.findMany({
      where: { storageKey: { in: keys } },
      select: { storageKey: true },
    });
    const attachedKeys = new Set(attached.map((image) => image.storageKey));
    let deleted = 0;
    for (const key of keys) {
      if (attachedKeys.has(key)) continue;
      await this.storage.deleteObject(key);
      deleted += 1;
    }
    return deleted;
  }
}
