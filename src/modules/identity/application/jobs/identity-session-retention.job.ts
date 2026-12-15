import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { SessionRepository } from '../../infrastructure/repositories/session.repository';

export const IDENTITY_SESSION_RETENTION_JOB = 'identity.sessions.retention';

/** Daily purge of expired refresh sessions (M14 housekeeping). */
@Injectable()
export class IdentitySessionRetentionJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    private readonly sessions: SessionRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(IDENTITY_SESSION_RETENTION_JOB, async () => {
      await this.purge();
    });
    await this.jobs.schedule(IDENTITY_SESSION_RETENTION_JOB, '15 3 * * *');
  }

  purge(now = new Date()): Promise<number> {
    return this.sessions.deleteExpired(now);
  }
}
