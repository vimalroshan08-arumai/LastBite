import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    try {
      await this.$connect();
    } catch (error) {
      throw new ServiceUnavailableException('Database connection is unavailable.', {
        cause: error,
      });
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
