import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { ExpirePrescriptionDecisionsCommand } from '../../../pharmacy-authorisation/application/commands/expire-prescription-decisions.command';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { CancelOrderService } from '../services/cancel-order.service';

export const RX_DECISION_EXPIRY_JOB = 'operations.commerce.rx-decision-expiry';
const RX_DECISION_EXPIRY_CRON = '0 * * * *';

/**
 * Hourly M11 housekeeping: undecided prescription requests past
 * `RX_DECISION_WINDOW_DAYS` are cancelled and their orders cancelled with
 * stock released (`OrderCancelled` reason `prescription_decision_expired`).
 * Both the pharmacy claim and the order claim are guarded, so concurrent scans
 * are safe.
 */
@Injectable()
export class RxDecisionExpiryJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(RxDecisionExpiryJob.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobsPort,
    private readonly pharmacy: PharmacyFacadePort,
    private readonly cancel: CancelOrderService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(RX_DECISION_EXPIRY_JOB, async () => {
      await this.scan();
    });
    await this.jobs.schedule(RX_DECISION_EXPIRY_JOB, RX_DECISION_EXPIRY_CRON);
  }

  /** Public so e2e (jobs disabled) can drive the scan directly. */
  async scan(now = new Date()): Promise<number> {
    const olderThan = new Date(
      now.getTime() -
        this.config.payments.rxDecisionWindowDays * 24 * 60 * 60 * 1000,
    );
    const affected = await this.pharmacy.expireDecisions(
      new ExpirePrescriptionDecisionsCommand(olderThan),
    );
    for (const order of affected) {
      try {
        await this.cancel.cancel({
          orderId: order.orderId,
          reason: 'prescription_decision_expired',
          restock: false,
          requestedBy: order.userId,
          idempotencyKey: `rx-expiry:${order.orderId}`,
        });
      } catch (error) {
        this.logger.error(
          `Rx decision expiry could not cancel order ${order.orderId}.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return affected.length;
  }
}
