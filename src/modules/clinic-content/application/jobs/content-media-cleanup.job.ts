import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { deleteStoredMedia } from '../../../../shared/storage/image-inspection';
import { ServiceRepository } from '../../infrastructure/repositories/service.repository';
import { StaffRepository } from '../../infrastructure/repositories/staff.repository';

export const SERVICE_MEDIA_CLEANUP_JOB =
  'operations.content.service-media-cleanup';
export const PROFILE_MEDIA_CLEANUP_JOB =
  'operations.content.profile-media-cleanup';
const SERVICE_MEDIA_CRON = '20 3 * * *';
const PROFILE_MEDIA_CRON = '25 3 * * *';
const PENDING_RETENTION_HOURS = 24;

/**
 * Removes stale `pending` service images and staff photos plus their objects.
 * Safe to run concurrently: each row is only cleared once.
 */
@Injectable()
export class ContentMediaCleanupJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly services: ServiceRepository,
    private readonly staff: StaffRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(SERVICE_MEDIA_CLEANUP_JOB, async () => {
      await this.cleanupServiceImages();
    });
    await this.jobs.schedule(SERVICE_MEDIA_CLEANUP_JOB, SERVICE_MEDIA_CRON);
    await this.jobs.work(PROFILE_MEDIA_CLEANUP_JOB, async () => {
      await this.cleanupStaffPhotos();
    });
    await this.jobs.schedule(PROFILE_MEDIA_CLEANUP_JOB, PROFILE_MEDIA_CRON);
  }

  /** Public so e2e can drive the cleanup directly. */
  async cleanupServiceImages(): Promise<number> {
    const rows = await this.services.findStalePendingImages(this.cutoff());
    for (const row of rows) {
      await this.services.update(row.id, {
        imageObjectKey: null,
        imageMimeType: null,
        imageByteSize: null,
        imageWidthPx: null,
        imageHeightPx: null,
        imageChecksum: null,
        imageAltText: null,
        imageDecorative: false,
        imageStatus: null,
        imageRenditions: Prisma.DbNull,
        imageUpdatedAt: null,
      });
      await deleteStoredMedia(this.storage, [
        row.imageObjectKey,
        ...renditionKeys(row.imageRenditions),
      ]);
    }
    return rows.length;
  }

  /** Public so e2e can drive the cleanup directly. */
  async cleanupStaffPhotos(): Promise<number> {
    const rows = await this.staff.findStalePendingPhotos(this.cutoff());
    for (const row of rows) {
      await this.staff.update(row.id, {
        photoObjectKey: null,
        photoMimeType: null,
        photoByteSize: null,
        photoWidthPx: null,
        photoHeightPx: null,
        photoChecksum: null,
        photoAltText: null,
        photoDecorative: false,
        photoStatus: null,
        photoRenditions: Prisma.DbNull,
        photoUpdatedAt: null,
      });
      await deleteStoredMedia(this.storage, [
        row.photoObjectKey,
        ...renditionKeys(row.photoRenditions),
      ]);
    }
    return rows.length;
  }

  private cutoff(): Date {
    return new Date(Date.now() - PENDING_RETENTION_HOURS * 60 * 60 * 1000);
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
