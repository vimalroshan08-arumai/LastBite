import { Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { JobsService } from './jobs.service';

@Controller('internal/jobs')
export class JobsController {
  constructor(
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
  ) {}

  @Post('run')
  run(@Headers('authorization') authorization?: string) {
    const secret = this.config.get<string>('JOBS_CRON_SECRET');
    const expected = secret ? Buffer.from(`Bearer ${secret}`) : Buffer.alloc(0);
    const provided = Buffer.from(authorization || '');
    if (!secret || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new UnauthorizedException();
    }
    return this.jobs.runScheduledTasks();
  }
}
