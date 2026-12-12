import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { CancelOrderService } from '../services/cancel-order.service';

export const ORDER_PAYMENT_EXPIRY_JOB =
  'operations.commerce.order-payment-expiry';
const ORDER_PAYMENT_EXPIRY_CRON = '*/15 * * * *';

/**
 * Every 15 minutes (M11): unpaid orders past `reservation_expires_at` fail
 * their pending payments, cancel the order, release reserved stock, publish
 * `OrderCancelled`, and notify the owner. The conditional cancel makes
 * concurrent scans safe.
 */
@Injectable()
export class OrderPaymentExpiryJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(OrderPaymentExpiryJob.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobsPort,
    private readonly payments: PaymentRepository,
    private readonly cancel: CancelOrderService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(ORDER_PAYMENT_EXPIRY_JOB, async () => {
      await this.scan();
    });
    await this.jobs.schedule(
      ORDER_PAYMENT_EXPIRY_JOB,
      ORDER_PAYMENT_EXPIRY_CRON,
    );
  }

  /** Public so e2e (jobs disabled) can drive the scan directly. */
  async scan(now = new Date()): Promise<number> {
    const expired = await this.payments.listExpiredOrders(now);
    let cancelled = 0;
    for (const order of expired) {
      try {
        const result = await this.payments.cancelOrder(
          order.id,
          'payment_window_expired',
          ['pending_payment', 'awaiting_payment'],
        );
        if (result.cancelled) {
          cancelled += 1;
          await this.cancel.publishCancelled(
            order.userId,
            order.id,
            'payment_window_expired',
          );
        }
      } catch (error) {
        this.logger.error(
          `Payment expiry could not cancel order ${order.id}.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return cancelled;
  }
}
