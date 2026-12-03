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
    'DIRECT_URL',
    'REDIS_URL',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'COLLECTION_CODE_KEY',
    'SUPABASE_URL',
    'SUPABASE_STORAGE_BUCKET',
    'STORAGE_PUBLIC_URL',
  ];
  for (const key of required) {
    if (typeof config[key] !== 'string' || !config[key]) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }
  if (!config.SUPABASE_SECRET_KEY && !config.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing required environment variable: SUPABASE_SECRET_KEY.');
  }
  let supabaseUrl: URL;
  let storagePublicUrl: URL;
  try {
    supabaseUrl = new URL(String(config.SUPABASE_URL));
    storagePublicUrl = new URL(String(config.STORAGE_PUBLIC_URL));
  } catch {
    throw new Error('SUPABASE_URL and STORAGE_PUBLIC_URL must be valid URLs.');
  }
  const bucket = String(config.SUPABASE_STORAGE_BUCKET);
  const expectedPublicPath = `/storage/v1/object/public/${bucket}`;
  if (
    !['http:', 'https:'].includes(supabaseUrl.protocol)
    || supabaseUrl.pathname !== '/'
    || storagePublicUrl.origin !== supabaseUrl.origin
    || storagePublicUrl.pathname.replace(/\/$/, '') !== expectedPublicPath
  ) {
    throw new Error('STORAGE_PUBLIC_URL must point to the public path of SUPABASE_STORAGE_BUCKET on SUPABASE_URL.');
  }
  if (
    config.MAX_UPLOAD_BYTES !== undefined
    && (!Number.isInteger(Number(config.MAX_UPLOAD_BYTES)) || Number(config.MAX_UPLOAD_BYTES) < 1)
  ) {
    throw new Error('MAX_UPLOAD_BYTES must be a positive integer.');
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
    if (supabaseUrl.protocol !== 'https:' || storagePublicUrl.protocol !== 'https:') {
      throw new Error('SUPABASE_URL and STORAGE_PUBLIC_URL must use HTTPS in production.');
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
