import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

describe('JobsController', () => {
  const secret = 'a'.repeat(40);
  const jobs = { runScheduledTasks: jest.fn().mockResolvedValue({ expiredListings: 0 }) };
  const config = {
    get: jest.fn().mockReturnValue(secret),
  } as unknown as ConfigService;
  const controller = new JobsController(config, jobs as unknown as JobsService);

  beforeEach(() => jobs.runScheduledTasks.mockClear());

  it('requires the configured bearer secret', () => {
    expect(() => controller.run()).toThrow(UnauthorizedException);
    expect(() => controller.run(`Bearer ${'b'.repeat(40)}`)).toThrow(UnauthorizedException);
    expect(jobs.runScheduledTasks).not.toHaveBeenCalled();
  });

  it('runs scheduled tasks with the configured bearer secret', async () => {
    await expect(controller.run(`Bearer ${secret}`)).resolves.toEqual({ expiredListings: 0 });
    expect(jobs.runScheduledTasks).toHaveBeenCalledTimes(1);
  });
});
