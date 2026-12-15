import { buildAppConfig, EnvVariables } from '../../../../config/config.types';
import { IdentityAuthTokenRetentionJob } from './identity-auth-token-retention.job';
import { IdentityExportCleanupJob } from './identity-export-cleanup.job';
import { IdentitySessionRetentionJob } from './identity-session-retention.job';

function config(jobsEnabled: 'true' | 'false') {
  const env = new EnvVariables();
  env.NODE_ENV = 'test';
  env.JOBS_ENABLED = jobsEnabled;
  return buildAppConfig(env);
}

describe('identity housekeeping jobs', () => {
  it('registers work and daily schedules only when jobs are enabled', async () => {
    const jobs = { work: jest.fn(), schedule: jest.fn(), enqueue: jest.fn() };
    const sessions = { deleteExpired: jest.fn() };
    const resetTokens = { deleteExpired: jest.fn() };
    const verificationTokens = { deleteExpired: jest.fn() };
    const exportsRepo = { findExpired: jest.fn(), clearObjectKey: jest.fn() };
    const storage = { deleteObject: jest.fn() };

    await new IdentitySessionRetentionJob(
      jobs,
      sessions as never,
      config('true'),
    ).onApplicationBootstrap();
    await new IdentityAuthTokenRetentionJob(
      jobs,
      resetTokens as never,
      verificationTokens as never,
      config('true'),
    ).onApplicationBootstrap();
    await new IdentityExportCleanupJob(
      jobs,
      exportsRepo as never,
      storage as never,
      config('true'),
    ).onApplicationBootstrap();

    expect(jobs.work).toHaveBeenCalledWith(
      'identity.sessions.retention',
      expect.any(Function),
    );
    expect(jobs.work).toHaveBeenCalledWith(
      'identity.auth_tokens.retention',
      expect.any(Function),
    );
    expect(jobs.work).toHaveBeenCalledWith(
      'identity.exports.cleanup',
      expect.any(Function),
    );
    expect(jobs.schedule).toHaveBeenCalledWith(
      'identity.sessions.retention',
      '15 3 * * *',
    );
    expect(jobs.schedule).toHaveBeenCalledWith(
      'identity.auth_tokens.retention',
      '20 3 * * *',
    );
    expect(jobs.schedule).toHaveBeenCalledWith(
      'identity.exports.cleanup',
      '30 3 * * *',
    );
  });

  it('does not touch pg-boss when jobs are disabled', async () => {
    const jobs = { work: jest.fn(), schedule: jest.fn(), enqueue: jest.fn() };
    await new IdentitySessionRetentionJob(
      jobs,
      { deleteExpired: jest.fn() } as never,
      config('false'),
    ).onApplicationBootstrap();
    await new IdentityAuthTokenRetentionJob(
      jobs,
      { deleteExpired: jest.fn() } as never,
      { deleteExpired: jest.fn() } as never,
      config('false'),
    ).onApplicationBootstrap();
    await new IdentityExportCleanupJob(
      jobs,
      { findExpired: jest.fn(), clearObjectKey: jest.fn() } as never,
      { deleteObject: jest.fn() } as never,
      config('false'),
    ).onApplicationBootstrap();
    expect(jobs.work).not.toHaveBeenCalled();
    expect(jobs.schedule).not.toHaveBeenCalled();
  });

  it('purges expired exports in batches and clears their object keys', async () => {
    const now = new Date('2026-12-01T00:00:00.000Z');
    const findExpired = jest
      .fn()
      .mockResolvedValueOnce([
        { id: 'row-1', objectKey: 'exports/u/1' },
        { id: 'row-2', objectKey: 'exports/u/2' },
      ])
      .mockResolvedValueOnce([]);
    const clearObjectKey = jest.fn();
    const deleteObject = jest.fn().mockResolvedValue(undefined);
    const job = new IdentityExportCleanupJob(
      { work: jest.fn(), schedule: jest.fn(), enqueue: jest.fn() },
      { findExpired, clearObjectKey } as never,
      { deleteObject } as never,
      config('false'),
    );
    const count = await job.purge(now, 2);
    expect(count).toBe(2);
    expect(deleteObject).toHaveBeenCalledWith('exports/u/1');
    expect(deleteObject).toHaveBeenCalledWith('exports/u/2');
    expect(clearObjectKey).toHaveBeenCalledWith('row-1');
    expect(clearObjectKey).toHaveBeenCalledWith('row-2');
  });
});
