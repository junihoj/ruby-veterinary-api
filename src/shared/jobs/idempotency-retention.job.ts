import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { PrismaService } from '../../prisma/prisma.service';
import { JobsPort } from './jobs.port';

export const IDEMPOTENCY_RETENTION_JOB = 'operations.idempotency.retention';

/**
 * Purges idempotency rows past the configured retention window. The unique
 * scope/key index plus the created_at index keep this a bounded delete.
 */
@Injectable()
export class IdempotencyRetentionJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work<{ retentionHours?: number }>(
      IDEMPOTENCY_RETENTION_JOB,
      async (data) => {
        await this.purge(data.retentionHours);
      },
    );
    await this.jobs.schedule(IDEMPOTENCY_RETENTION_JOB, '0 3 * * *', {
      retentionHours: this.config.idempotencyRetentionHours,
    });
  }

  async purge(retentionHours?: number): Promise<number> {
    const hours = retentionHours ?? this.config.idempotencyRetentionHours;
    const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
    const result = await this.prisma.idempotencyKey.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  }
}
