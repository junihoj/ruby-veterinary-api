import { buildAppConfig, EnvVariables } from '../../../../config/config.types';
import { ChatRetentionJob } from './chat-retention.job';

function config(jobsEnabled: 'true' | 'false', retentionDays = '30') {
  const env = new EnvVariables();
  env.NODE_ENV = 'test';
  env.JOBS_ENABLED = jobsEnabled;
  env.CHAT_RETENTION_DAYS = retentionDays;
  return buildAppConfig(env);
}

describe('ChatRetentionJob', () => {
  it('registers work and schedule only when jobs are enabled', async () => {
    const jobs = { work: jest.fn(), schedule: jest.fn(), enqueue: jest.fn() };
    await new ChatRetentionJob(
      jobs,
      { purgeOlderThan: jest.fn() } as never,
      config('true'),
    ).onApplicationBootstrap();
    expect(jobs.work).toHaveBeenCalledWith(
      'messaging.chat.retention',
      expect.any(Function),
    );
    expect(jobs.schedule).toHaveBeenCalledWith(
      'messaging.chat.retention',
      '45 3 * * *',
    );

    const disabled = {
      work: jest.fn(),
      schedule: jest.fn(),
      enqueue: jest.fn(),
    };
    await new ChatRetentionJob(
      disabled,
      { purgeOlderThan: jest.fn() } as never,
      config('false'),
    ).onApplicationBootstrap();
    expect(disabled.work).not.toHaveBeenCalled();
    expect(disabled.schedule).not.toHaveBeenCalled();
  });

  it('computes the cutoff from CHAT_RETENTION_DAYS and delegates to the repository', async () => {
    const now = new Date('2026-12-01T00:00:00.000Z');
    const purgeOlderThan = jest.fn().mockResolvedValue(3);
    const job = new ChatRetentionJob(
      { work: jest.fn(), schedule: jest.fn(), enqueue: jest.fn() },
      { purgeOlderThan } as never,
      config('false', '14'),
    );
    await expect(job.purge(now)).resolves.toBe(3);
    expect(purgeOlderThan).toHaveBeenCalledWith(
      new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
      now,
    );
  });
});
