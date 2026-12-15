import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { gzipSync } from 'node:zlib';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { CareCoordinationFacadePort } from '../../../care-coordination/application/facades/care-coordination-facade-port';
import { CareMessagingFacadePort } from '../../../care-messaging/application/facades/care-messaging-facade-port';
import { ClientRecordsFacadePort } from '../../../client-patient-records/application/facades/client-records-facade-port';
import { CommerceFacadePort } from '../../../commerce/application/facades/commerce-facade-port';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { PublishingFacadePort } from '../../../publishing/application/facades/publishing-facade-port';
import { DataExportRequestRepository } from '../../infrastructure/repositories/data-export.repository';
import { DATA_EXPORT_JOB } from '../handlers/account-lifecycle.handlers';
import { IdentityFacadePort } from '../facades/identity-facade-port';
import { DataExportReady } from '../events/account.events';

const MAX_URL_TTL_HOURS = 24 * 7;

/**
 * Async account data export (M14). Gathers sections through owning facade
 * reads only, writes a gzipped JSON archive to object storage, signs a
 * time-limited download URL, marks the request completed, and emits
 * `DataExportReady`. Failures are recorded with safe text only.
 */
@Injectable()
export class DataExportJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(DataExportJob.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobsPort,
    private readonly moduleRef: ModuleRef,
    private readonly identity: IdentityFacadePort,
    private readonly exports: DataExportRequestRepository,
    private readonly storage: ObjectStoragePort,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work<{ requestId: string; userId: string }>(
      DATA_EXPORT_JOB,
      async (data) => {
        await this.process(data.requestId, data.userId);
      },
    );
  }

  async process(requestId: string, userId: string): Promise<void> {
    const claimed = await this.exports.markProcessing(requestId);
    if (!claimed) return;
    try {
      const archive = await this.collectArchive(userId);
      const gzipped = gzipSync(Buffer.from(JSON.stringify(archive), 'utf8'));
      const key = `exports/${userId}/${requestId}`;
      await this.storage.putObject(key, gzipped, 'application/gzip');

      const ttlHours = Math.min(
        this.config.identity.dataExportUrlTtlHours,
        MAX_URL_TTL_HOURS,
      );
      const ttlSeconds = ttlHours * 60 * 60;
      const signed = await this.storage.presignDownload(key, ttlSeconds);
      const completedAt = new Date();
      const expiresAt = new Date(completedAt.getTime() + ttlSeconds * 1000);
      await this.exports.markCompleted(requestId, key, completedAt, expiresAt);
      await this.events.publish(
        new DataExportReady(
          {
            userId: PrefixedId.format('user', userId),
            requestId,
            downloadUrl: signed.url,
            expiresAt: expiresAt.toISOString(),
          },
          { aggregateType: 'DataExportRequest', aggregateId: requestId },
        ),
      );
    } catch (error) {
      this.logger.warn(
        `Data export ${requestId} failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      await this.exports.markFailed(
        requestId,
        'Export generation failed. Please request a new export.',
      );
    }
  }

  private async collectArchive(
    userId: string,
  ): Promise<Record<string, unknown>> {
    const identityData = await this.identity.exportIdentityData(userId);
    if (!identityData) throw new Error('export-user-not-found');

    const clients = this.facade(ClientRecordsFacadePort);
    const care = this.facade(CareCoordinationFacadePort);
    const commerce = this.facade(CommerceFacadePort);
    const pharmacy = this.facade(PharmacyFacadePort);
    const messaging = this.facade(CareMessagingFacadePort);
    const publishing = this.facade(PublishingFacadePort);

    const [
      clientRecords,
      careCoordination,
      commerceData,
      pharmacyData,
      careMessaging,
      newsletter,
    ] = await Promise.all([
      clients
        ? clients.exportClientData(userId)
        : Promise.resolve({ client: null, pets: [] }),
      care
        ? care.exportCareCoordinationData(userId)
        : Promise.resolve({ appointmentRequests: [], intakeSubmissions: [] }),
      commerce
        ? commerce.exportCommerceData(userId)
        : Promise.resolve({
            orders: [],
            subscriptions: [],
            downloadGrants: [],
          }),
      pharmacy
        ? pharmacy.exportPharmacyData(userId)
        : Promise.resolve({ prescriptionRequests: [] }),
      messaging
        ? messaging.exportCareMessagingData(userId)
        : Promise.resolve({ conversations: [] }),
      publishing
        ? publishing.getNewsletterSubscription(identityData.email)
        : Promise.resolve(null),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      identity: identityData,
      clientRecords,
      careCoordination,
      commerce: commerceData,
      pharmacy: pharmacyData,
      careMessaging,
      publishing: { newsletterSubscription: newsletter },
    };
  }

  private facade<T>(token: abstract new (...args: never[]) => T): T | null {
    try {
      return this.moduleRef.get(token, { strict: false });
    } catch {
      return null;
    }
  }
}
