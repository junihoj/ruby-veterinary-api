import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { CareMessagingAccountDataRepository } from '../../infrastructure/repositories/account-data.repository';

export const CHAT_RETENTION_JOB = 'messaging.chat.retention';

/**
 * Daily retention cleanup for old closed/inactive conversations (M14).
 * Preserves active sessions, open handoffs, and rows newer than the window.
 */
@Injectable()
export class ChatRetentionJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    private readonly accountData: CareMessagingAccountDataRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(CHAT_RETENTION_JOB, async () => {
      await this.purge();
    });
    await this.jobs.schedule(CHAT_RETENTION_JOB, '45 3 * * *');
  }

  purge(now = new Date()): Promise<number> {
    const cutoff = new Date(
      now.getTime() - this.config.chat.retentionDays * 24 * 60 * 60 * 1000,
    );
    return this.accountData.purgeOlderThan(cutoff, now);
  }
}
