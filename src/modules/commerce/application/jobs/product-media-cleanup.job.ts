import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { deleteStoredMedia } from '../../../../shared/storage/image-inspection';
import { ProductMediaRepository } from '../../infrastructure/repositories/product-media.repository';

export const PRODUCT_MEDIA_CLEANUP_JOB =
  'operations.commerce.product-media-cleanup';
const PRODUCT_MEDIA_CLEANUP_CRON = '0 3 * * *';
const PENDING_RETENTION_HOURS = 24;

@Injectable()
export class ProductMediaCleanupJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly media: ProductMediaRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(PRODUCT_MEDIA_CLEANUP_JOB, async () => {
      await this.cleanup();
    });
    await this.jobs.schedule(
      PRODUCT_MEDIA_CLEANUP_JOB,
      PRODUCT_MEDIA_CLEANUP_CRON,
    );
  }

  /** Public so e2e can drive the cleanup directly. */
  async cleanup(): Promise<number> {
    const cutoff = new Date(
      Date.now() - PENDING_RETENTION_HOURS * 60 * 60 * 1000,
    );
    const rows = await this.media.findStalePending(cutoff);
    for (const row of rows) {
      await this.media.softDelete(row.id);
      await deleteStoredMedia(this.storage, [
        row.objectKey,
        ...renditionKeys(row.renditions),
      ]);
    }
    return rows.length;
  }
}

function renditionKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) =>
      typeof entry === 'object' && entry !== null && 'key' in entry
        ? (entry as { key?: unknown }).key
        : null,
    )
    .filter((key): key is string => typeof key === 'string');
}
