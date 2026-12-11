import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../config/config.types';
import { CachePort } from '../../../shared/cache/cache.port';
import { CareMessagingFacadePort } from '../../care-messaging/application/facades/care-messaging-facade-port';
import { CareCoordinationFacadePort } from '../../care-coordination/application/facades/care-coordination-facade-port';
import { CommerceFacadePort } from '../../commerce/application/facades/commerce-facade-port';
import { NotificationsFacadePort } from '../../notifications/application/facades/notifications-facade-port';
import { PharmacyFacadePort } from '../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { PublishingFacadePort } from '../../publishing/application/facades/publishing-facade-port';
import { AlertService } from './alert.service';
import type { DashboardDto, DashboardResult } from './dashboard.types';

export const DASHBOARD_CACHE_KEY = 'ops:dashboard:v1';
const DAY_MS = 24 * 3_600_000;

/**
 * Assembles the live operations dashboard from facade reads. The assembled
 * response is cached under `ops:dashboard:v1` for
 * `OPS_DASHBOARD_CACHE_SECONDS`; `meta.cached` proves whether a request was
 * served from that cache. No snapshot table exists (deferred until the
 * documented latency/row-count trigger).
 */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly cache: CachePort,
    private readonly alerts: AlertService,
    private readonly care: CareCoordinationFacadePort,
    private readonly pharmacy: PharmacyFacadePort,
    private readonly commerce: CommerceFacadePort,
    private readonly notifications: NotificationsFacadePort,
    private readonly publishing: PublishingFacadePort,
    private readonly messaging: CareMessagingFacadePort,
  ) {}

  async get(): Promise<DashboardResult> {
    const cached = this.cache.get<DashboardDto>(DASHBOARD_CACHE_KEY);
    if (cached) return { dashboard: cached, cached: true };

    const dashboard = await this.build();
    this.cache.set(DASHBOARD_CACHE_KEY, dashboard, {
      ttlSeconds: this.config.operations.dashboardCacheSeconds,
    });
    return { dashboard, cached: false };
  }

  /** Forces the next request to recompute (tests and operators). */
  invalidate(): void {
    this.cache.delete(DASHBOARD_CACHE_KEY);
  }

  private async build(): Promise<DashboardDto> {
    const threshold = this.config.operations.lowStockDefaultThreshold;
    const [severity, intake, pharmacy, commerce, inbox, failures, newsletter] =
      await Promise.all([
        this.alerts.countOpenBySeverity(),
        this.care.getDashboardCounts(),
        this.pharmacy.getDashboardCounts(),
        this.commerce.getDashboardCounts(threshold),
        this.messaging.getHandoffCounts(),
        this.notifications.countFailuresSince(new Date(Date.now() - DAY_MS)),
        this.publishing.getNewsletterCounts(),
      ]);

    return {
      alerts: {
        info: severity.info ?? 0,
        warning: severity.warning ?? 0,
        critical: severity.critical ?? 0,
        total:
          (severity.info ?? 0) +
          (severity.warning ?? 0) +
          (severity.critical ?? 0),
      },
      intake,
      pharmacy,
      orders: {
        awaitingPrescription: commerce.awaitingPrescription,
        awaitingPayment: commerce.awaitingPayment,
        awaitingFulfilment: commerce.awaitingFulfilment,
      },
      inventory: { lowStock: commerce.lowStock },
      inbox: {
        activeHandoffs: inbox.active,
        unclaimedHandoffs: inbox.unclaimed,
      },
      notifications: { failuresLast24h: failures },
      newsletter,
      generatedAt: new Date().toISOString(),
      cacheTtlSeconds: this.config.operations.dashboardCacheSeconds,
    };
  }
}
