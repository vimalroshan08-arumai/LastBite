import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { ListingsModule } from './listings/listings.module';
import { PrismaService } from './prisma/prisma.service';
import { PrismaModule } from './prisma/prisma.module';
import { RedisService } from './redis/redis.service';
import { RedisModule } from './redis/redis.module';
import { UsersModule } from './users/users.module';
import { AssistantModule } from './assistant/assistant.module';

describe('shared module wiring', () => {
  it('resolves infrastructure dependencies for health, listings, users, and the assistant', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({
            REDIS_URL: 'redis://127.0.0.1:6379',
            DIRECT_DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
            STORAGE_BUCKET: 'test-bucket',
            STORAGE_PUBLIC_URL: 'http://127.0.0.1:9000',
            STORAGE_PUBLIC_ENDPOINT: 'http://127.0.0.1:9000',
          })],
        }),
        PrismaModule,
        RedisModule,
        AuthModule,
        HealthModule,
        ListingsModule,
        UsersModule,
        AssistantModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(RedisService)
      .useValue({})
      .compile();

    await moduleRef.close();
  });
});
