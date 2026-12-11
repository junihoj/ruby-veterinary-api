import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { AlertService } from '../alert.service';

export const PHARMACY_SLA_SCAN_JOB = 'operations.pharmacy.sla-scan';
export const PHARMACY_SLA_SCAN_CRON = '*/15 * * * *';

/**
 * Every 15 minutes: raise one `pharmacy_sla_breach` alert per prescription
 * request that has sat in `pending`/`queried` past `PHARMACY_SLA_HOURS`.
 * Dedupe-keyed, so a repeated scan increments `repeat_count` instead of
 * flooding the dashboard.
 */
@Injectable()
export class PharmacySlaScanJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly pharmacy: PharmacyFacadePort,
    private readonly alerts: AlertService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(PHARMACY_SLA_SCAN_JOB, async () => {
      await this.scan();
    });
    await this.jobs.schedule(PHARMACY_SLA_SCAN_JOB, PHARMACY_SLA_SCAN_CRON);
  }

  /** Public so e2e (jobs disabled) can drive the scan directly. */
  async scan(): Promise<number> {
    const breaches = await this.pharmacy.listSlaBreaches(
      this.config.operations.pharmacySlaHours,
    );
    for (const breach of breaches) {
      await this.alerts.raise({
        type: 'pharmacy_sla_breach',
        severity: 'warning',
        title: 'Prescription review overdue',
        summary: `Prescription request has waited ${breach.ageHours}h (SLA ${this.config.operations.pharmacySlaHours}h).`,
        sourceType: 'prescription_request',
        sourceId: breach.prescriptionRequestId,
        dedupeKey: `pharmacy_sla:${breach.prescriptionRequestId}`,
        payload: {
          prescriptionRequestId: breach.prescriptionRequestId,
          orderId: breach.orderId,
          status: breach.status,
          requestedAt: breach.requestedAt,
          ageHours: breach.ageHours,
        },
      });
    }
    return breaches.length;
  }
}
