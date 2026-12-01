import { ConfigService } from '@nestjs/config';
import { ConflictException } from '@nestjs/common';
import { JobsService } from './jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { StorageService } from '../storage/storage.service';
import { ListingsService } from '../listings/listings.service';
import { ReservationsService } from '../reservations/reservations.service';

function createService(redisOverrides: Partial<RedisService> = {}) {
  const config = {
    getOrThrow: (key: string) => key === 'REDIS_URL' ? 'rediss://default:token@example.upstash.io:6379' : '',
    get: (key: string) => key === 'RUN_BACKGROUND_WORKER' ? 'false' : undefined,
  } as ConfigService;
  const redis = {
    acquireLock: jest.fn().mockResolvedValue('OK'),
    releaseLock: jest.fn().mockResolvedValue(undefined),
    ...redisOverrides,
  } as unknown as RedisService;
  const reservations = {
    expireDueReservations: jest.fn().mockResolvedValue(2),
    sendPickupReminders: jest.fn().mockResolvedValue(3),
  } as unknown as ReservationsService;
  const listings = {
    expireDueListings: jest.fn().mockResolvedValue(4),
  } as unknown as ListingsService;
  const service = new JobsService(
    config,
    {} as PrismaService,
    redis,
    {} as StorageService,
    listings,
    reservations,
  );
  return { service, redis, reservations, listings };
}

describe('JobsService scheduled fallback', () => {
  it('runs idempotent scheduled operations under one distributed lock', async () => {
    const { service, redis, reservations, listings } = createService();

    await expect(service.runScheduledTasks()).resolves.toEqual({
      expiredReservations: 2,
      expiredListings: 4,
      remindersCreated: 3,
    });

    expect(redis.acquireLock).toHaveBeenCalledWith(
      'lastbite:scheduled-jobs',
      expect.any(String),
      600_000,
    );
    expect(redis.releaseLock).toHaveBeenCalledWith(
      'lastbite:scheduled-jobs',
      expect.any(String),
    );
    expect(reservations.expireDueReservations).toHaveBeenCalledTimes(1);
    expect(listings.expireDueListings).toHaveBeenCalledTimes(1);
    expect(reservations.sendPickupReminders).toHaveBeenCalledTimes(1);
  });

  it('does not execute a second run while another instance holds the lock', async () => {
    const { service, redis, reservations } = createService({
      acquireLock: jest.fn().mockResolvedValue(null),
    });

    await expect(service.runScheduledTasks()).rejects.toBeInstanceOf(ConflictException);
    expect(reservations.expireDueReservations).not.toHaveBeenCalled();
    expect(redis.releaseLock).not.toHaveBeenCalled();
  });

  it('releases the lock when a scheduled operation fails', async () => {
    const { service, redis, reservations } = createService();
    jest.mocked(reservations.expireDueReservations).mockRejectedValue(new Error('database unavailable'));

    await expect(service.runScheduledTasks()).rejects.toThrow('database unavailable');
    expect(redis.releaseLock).toHaveBeenCalledTimes(1);
  });
});
