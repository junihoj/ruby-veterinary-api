import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { DataExportRequestRepository } from '../../infrastructure/repositories/data-export.repository';

export const IDENTITY_EXPORT_CLEANUP_JOB = 'identity.exports.cleanup';

/** Daily cleanup of expired export archives; request metadata is retained. */
@Injectable()
export class IdentityExportCleanupJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    private readonly exports: DataExportRequestRepository,
    private readonly storage: ObjectStoragePort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(IDENTITY_EXPORT_CLEANUP_JOB, async () => {
      await this.purge();
    });
    await this.jobs.schedule(IDENTITY_EXPORT_CLEANUP_JOB, '30 3 * * *');
  }

  async purge(now = new Date(), batchSize = 100): Promise<number> {
    let cleared = 0;
    for (;;) {
      const rows = await this.exports.findExpired(now, batchSize);
      if (rows.length === 0) break;
      for (const row of rows) {
        if (!row.objectKey) continue;
        try {
          await this.storage.deleteObject(row.objectKey);
          await this.exports.clearObjectKey(row.id);
          cleared += 1;
        } catch {
          // Leave the key in place so the next run retries the delete.
        }
      }
      if (rows.length < batchSize) break;
    }
    return cleared;
  }
}
