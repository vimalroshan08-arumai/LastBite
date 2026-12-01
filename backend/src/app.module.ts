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
import { AssistantModule } from './assistant/assistant.module';

function validateEnvironment(config: Record<string, unknown>) {
  const required = [
    'DATABASE_URL',
    'DIRECT_DATABASE_URL',
    'REDIS_URL',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'COLLECTION_CODE_KEY',
    'STORAGE_BUCKET',
  ];
  for (const key of required) {
    if (typeof config[key] !== 'string' || !config[key]) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }
  if (!config.STORAGE_PUBLIC_URL && !config.STORAGE_PUBLIC_ENDPOINT) {
    throw new Error('Missing required environment variable: STORAGE_PUBLIC_URL.');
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
    const frontendUrl = String(config.FRONTEND_URL || '');
    const corsOrigins = String(config.CORS_ORIGIN || '').split(',').map((origin) => origin.trim());
    if (!frontendUrl || !corsOrigins.includes(frontendUrl)) {
      throw new Error('FRONTEND_URL must be included in CORS_ORIGIN in production.');
    }
    if (
      new URL(frontendUrl).protocol !== 'https:'
      || new URL(frontendUrl).origin !== frontendUrl
      || corsOrigins.some((origin) => {
        const parsedOrigin = new URL(origin);
        return parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== origin;
      })
    ) {
      throw new Error('FRONTEND_URL and every production CORS_ORIGIN must use HTTPS.');
    }
    if (!config.STORAGE_ENDPOINT || !config.STORAGE_ACCESS_KEY || !config.STORAGE_SECRET_KEY) {
      throw new Error('STORAGE_ENDPOINT and R2 access credentials are required in production.');
    }
    if (config.COOKIE_SAME_SITE && !['none', 'lax', 'strict'].includes(String(config.COOKIE_SAME_SITE).toLowerCase())) {
      throw new Error('COOKIE_SAME_SITE must be none, lax, or strict.');
    }
    if (config.RUN_BACKGROUND_WORKER === 'false' && String(config.JOBS_CRON_SECRET || '').length < 32) {
      throw new Error('JOBS_CRON_SECRET must be at least 32 characters when RUN_BACKGROUND_WORKER is false.');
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
    AssistantModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
