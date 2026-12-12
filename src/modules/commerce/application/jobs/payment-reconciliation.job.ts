import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PaymentGatewayPort } from '../../infrastructure/payment/payment-gateway.port';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import {
  DownloadGrantIssued,
  PaymentCaptured,
  PaymentReconciliationMismatch,
} from '../events/commerce.events';
import { PaymentFailed } from '../events/payment-failed.event';
import { PaymentWebhookRejected } from '../events/payment-webhook-rejected.event';
import { toMinor } from '../money';
import { PaymentSessionService } from '../services/payment-session.service';

export const PAYMENT_RECONCILIATION_JOB =
  'operations.commerce.payment-reconciliation';
const PAYMENT_RECONCILIATION_CRON = '0 * * * *';
const STALE_MINUTES = 30;

/**
 * Hourly reconciliation (M11): stale pending payments are checked against the
 * provider so a missed webhook cannot leave money uncaptured or stock held.
 * A provider success is applied through the shared capture path only when the
 * amount and currency match the stored payment; anything else raises a
 * critical `PaymentWebhookRejected`/`PaymentReconciliationMismatch` and is
 * never applied. Also retries hosted sessions for approved orders whose
 * session issuance previously failed.
 */
@Injectable()
export class PaymentReconciliationJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(PaymentReconciliationJob.name);
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobsPort,
    private readonly payments: PaymentRepository,
    private readonly orders: OrderRepository,
    private readonly gateway: PaymentGatewayPort,
    private readonly sessions: PaymentSessionService,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(PAYMENT_RECONCILIATION_JOB, async () => {
      await this.scan();
    });
    await this.jobs.schedule(
      PAYMENT_RECONCILIATION_JOB,
      PAYMENT_RECONCILIATION_CRON,
    );
  }

  /** Public so e2e (jobs disabled) can drive a scan directly. */
  async scan(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let settled = 0;
    try {
      const olderThan = new Date(now.getTime() - STALE_MINUTES * 60 * 1000);
      const stale = await this.payments.listPendingForReconciliation(olderThan);
      for (const payment of stale) {
        try {
          if (await this.reconcileOne(payment)) settled += 1;
        } catch (error) {
          this.logger.error(
            `Reconciliation failed for payment ${payment.id}.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
      await this.retryMissingSessions();
    } finally {
      this.running = false;
    }
    return settled;
  }

  private async reconcileOne(payment: {
    id: string;
    orderId: string;
    gatewayPaymentRef: string;
    amount: { toString(): string };
    currency: string;
  }): Promise<boolean> {
    const transaction = await this.gateway.fetchTransaction(
      payment.gatewayPaymentRef,
    );
    const storedAmount = payment.amount.toString();

    if (transaction.status === 'pending') return false;

    const mismatch =
      transaction.currency !== payment.currency ||
      toMinor(transaction.amount) !== toMinor(storedAmount);

    if (transaction.status === 'succeeded' && mismatch) {
      await this.mismatch(payment, 'amount_mismatch');
      return false;
    }
    if (transaction.status === 'failed') {
      const failed = await this.payments.failPending(
        payment.id,
        payment.orderId,
        'reconciled_failed',
        transaction.failureReason ?? null,
      );
      if (failed) {
        await this.publish(
          new PaymentFailed(
            {
              paymentId: payment.id,
              orderId: payment.orderId,
              userId: '',
              failureCode: 'reconciled_failed',
            },
            { aggregateType: 'Payment', aggregateId: payment.id },
          ),
        );
      }
      return failed;
    }

    if (mismatch) {
      await this.mismatch(payment, 'reconciliation_mismatch');
      return false;
    }

    const captured = await this.payments.confirmCapture(
      payment.id,
      payment.orderId,
      { authorizationCode: transaction.authorizationCode ?? null },
    );
    if (!captured.captured) return false;

    const order = await this.orders.findForPayment(payment.orderId);
    const userId = order?.userId ?? '';
    await this.publish(
      new PaymentCaptured(
        {
          orderId: payment.orderId,
          paymentId: payment.id,
          userId,
          amount: storedAmount,
          currency: payment.currency,
          gateway: this.gateway.name,
        },
        { aggregateType: 'Payment', aggregateId: payment.id },
      ),
    );
    if (captured.grantIds.length > 0) {
      await this.publish(
        new DownloadGrantIssued(
          {
            orderId: payment.orderId,
            userId,
            grantIds: captured.grantIds,
            productIds: captured.productIds,
          },
          { aggregateType: 'Order', aggregateId: payment.orderId },
        ),
      );
    }
    return true;
  }

  /** Approved orders whose session issuance failed get another attempt. */
  private async retryMissingSessions(): Promise<void> {
    const orders = await this.payments.listAwaitingPaymentWithoutSession();
    for (const order of orders) {
      const row = await this.orders.findForPayment(order.id);
      if (!row || row.status !== 'awaiting_payment') continue;
      try {
        await this.sessions.issueForOrder({
          orderId: row.id,
          userId: row.userId,
          amount: row.grandTotal.toString(),
          currency: row.currency,
        });
      } catch (error) {
        this.logger.warn(
          `Payment session retry still failing for order ${row.id}.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async mismatch(
    payment: { orderId: string; gatewayPaymentRef: string },
    reason: string,
  ): Promise<void> {
    await this.publish(
      new PaymentReconciliationMismatch(
        {
          orderId: PrefixedId.format('order', payment.orderId),
          paymentReference: payment.gatewayPaymentRef,
          reason,
        },
        { aggregateType: 'Payment', aggregateId: payment.gatewayPaymentRef },
      ),
    );
    await this.publish(
      new PaymentWebhookRejected(
        { hourBucket: new Date().toISOString().slice(0, 13), reason },
        { aggregateType: 'PaymentWebhook' },
      ),
    );
  }

  private async publish(
    event:
      | PaymentCaptured
      | DownloadGrantIssued
      | PaymentFailed
      | PaymentReconciliationMismatch
      | PaymentWebhookRejected,
  ): Promise<void> {
    try {
      await this.events.publish(event);
    } catch (error) {
      this.logger.error(
        `Failed to publish ${event.eventName}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
