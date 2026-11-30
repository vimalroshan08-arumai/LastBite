import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { ImpactModule } from './impact/impact.module';
import { ListingsModule } from './listings/listings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfilesModule } from './profiles/profiles.module';
import { ReservationsModule } from './reservations/reservations.module';
import { RedisModule } from './redis/redis.module';
import { StorageModule } from './storage/storage.module';
import { AdminModule } from './admin/admin.module';
import { JobsModule } from './jobs/jobs.module';
import { UsersModule } from './users/users.module';

function validateEnvironment(config: Record<string, unknown>) {
  const required = [
    'DATABASE_URL',
    'REDIS_URL',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'COLLECTION_CODE_KEY',
    'STORAGE_BUCKET',
    'STORAGE_PUBLIC_ENDPOINT',
  ];
  for (const key of required) {
    if (typeof config[key] !== 'string' || !config[key]) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }
  if (config.NODE_ENV === 'production') {
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'COLLECTION_CODE_KEY']) {
      const value = config[key] as string;
      if (value.length < 32 || value.startsWith('local-') || value.startsWith('replace-')) {
        throw new Error(`${key} must be a unique secret of at least 32 characters in production.`);
      }
    }
    if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
      throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production.');
    }
    if (String(config.CORS_ORIGIN || '').includes('*')) {
      throw new Error('CORS_ORIGIN must not contain a wildcard in production.');
    }
  }
  return config;
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    RedisModule,
    StorageModule,
    AuthModule,
    HealthModule,
    ListingsModule,
    ReservationsModule,
    ProfilesModule,
    ImpactModule,
    NotificationsModule,
    AdminModule,
    JobsModule,
    UsersModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
