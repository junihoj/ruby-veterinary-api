import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { CommerceFacadePort } from '../../../commerce/application/facades/commerce-facade-port';
import { AlertService } from '../alert.service';

export const LOW_STOCK_SCAN_JOB = 'operations.inventory.low-stock-scan';
export const LOW_STOCK_SCAN_CRON = '*/15 * * * *';

/**
 * Every 15 minutes: raise one `low_stock` alert per active variant whose
 * available stock (`stock_quantity - stock_reserved`, clamped at zero) is at or
 * below its threshold override or `LOW_STOCK_DEFAULT_THRESHOLD`. Dedupe-keyed
 * per variant.
 */
@Injectable()
export class LowStockScanJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly commerce: CommerceFacadePort,
    private readonly alerts: AlertService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(LOW_STOCK_SCAN_JOB, async () => {
      await this.scan();
    });
    await this.jobs.schedule(LOW_STOCK_SCAN_JOB, LOW_STOCK_SCAN_CRON);
  }

  /** Public so e2e (jobs disabled) can drive the scan directly. */
  async scan(): Promise<number> {
    const variants = await this.commerce.listLowStockVariants(
      this.config.operations.lowStockDefaultThreshold,
    );
    for (const variant of variants) {
      await this.alerts.raise({
        type: 'low_stock',
        severity: 'info',
        title: `Low stock: ${variant.name}`,
        summary: `${variant.sku} has ${variant.available} available (threshold ${variant.threshold}).`,
        sourceType: 'product_variant',
        sourceId: variant.variantId,
        dedupeKey: `low_stock:${variant.variantId}`,
        payload: {
          variantId: variant.variantId,
          productId: variant.productId,
          sku: variant.sku,
          available: variant.available,
          threshold: variant.threshold,
        },
      });
    }
    return variants.length;
  }
}
