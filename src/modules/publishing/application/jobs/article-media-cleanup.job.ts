import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { deleteStoredMedia } from '../../../../shared/storage/image-inspection';
import { ArticleImageRepository } from '../../infrastructure/repositories/article-image.repository';

export const ARTICLE_MEDIA_CLEANUP_JOB =
  'operations.publishing.article-media-cleanup';
const ARTICLE_MEDIA_CLEANUP_CRON = '10 3 * * *';
const PENDING_RETENTION_HOURS = 24;

@Injectable()
export class ArticleMediaCleanupJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly images: ArticleImageRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(ARTICLE_MEDIA_CLEANUP_JOB, async () => {
      await this.cleanup();
    });
    await this.jobs.schedule(
      ARTICLE_MEDIA_CLEANUP_JOB,
      ARTICLE_MEDIA_CLEANUP_CRON,
    );
  }

  /** Public so e2e can drive the cleanup directly. */
  async cleanup(): Promise<number> {
    const cutoff = new Date(
      Date.now() - PENDING_RETENTION_HOURS * 60 * 60 * 1000,
    );
    const rows = await this.images.findStalePending(cutoff);
    for (const row of rows) {
      await this.images.softDelete(row.id);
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
