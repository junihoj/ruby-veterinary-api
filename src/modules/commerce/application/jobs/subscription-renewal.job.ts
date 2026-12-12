import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import type { IntegrationEvent } from '../../../../shared/integration/integration-event';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { PaymentGatewayPort } from '../../infrastructure/payment/payment-gateway.port';
import type { StoredChargeResult } from '../../infrastructure/payment/payment-gateway.port';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import {
  OrderRepository,
  type PlaceOrderLine,
} from '../../infrastructure/repositories/order.repository';
import { SubscriptionRepository } from '../../infrastructure/repositories/subscription.repository';
import { StockConflictError } from '../../infrastructure/errors';
import {
  DownloadGrantIssued,
  PaymentCaptured,
  SubscriptionPaused,
  SubscriptionRenewed,
} from '../events/commerce.events';
import { SubscriptionRenewalFailed } from '../events/subscription-renewal-failed.event';
import { computeTotals, fromMinor, moneyPolicyFrom, toMinor } from '../money';
import { firstDueDate } from '../subscription-schedule';

export const SUBSCRIPTIONS_RENEWAL_JOB =
  'operations.commerce.subscriptions.renew';

const MAX_CLAIMS_PER_SCAN = 25;
const SUBSCRIPTION_QUANTITY = 1;

/**
 * Durable auto-refill (M11): one pg-boss cron handler replaces the M3b
 * in-process timer. Each due row is claimed with a conditional `next_order_at`
 * advance and a unique `(subscription_id, period)` ledger row, so concurrent
 * scans, restarts, and retries can never double-charge. The stored provider
 * authorization is charged off-session; failures enter the configured dunning
 * schedule and eventually pause the subscription with an owner notification.
 */
@Injectable()
export class SubscriptionRenewalJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(SubscriptionRenewalJob.name);
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobsPort,
    private readonly subscriptions: SubscriptionRepository,
    private readonly orders: OrderRepository,
    private readonly payments: PaymentRepository,
    private readonly gateway: PaymentGatewayPort,
    private readonly identity: IdentityFacadePort,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(SUBSCRIPTIONS_RENEWAL_JOB, async () => {
      await this.scan();
    });
    await this.jobs.schedule(
      SUBSCRIPTIONS_RENEWAL_JOB,
      this.config.subscriptions.renewalCron,
    );
  }

  /** Public so e2e (jobs disabled) and operators can drive a scan directly. */
  async scan(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const due = await this.subscriptions.listDue(
        MAX_CLAIMS_PER_SCAN,
        new Date(),
      );
      for (const subscription of due) {
        try {
          await this.processOne(subscription);
        } catch (error) {
          // One broken row must never stall the rest of the scan.
          this.logger.error(
            `Subscription ${subscription.id}: renewal failed.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async processOne(
    subscription: Awaited<
      ReturnType<SubscriptionRepository['listDue']>
    >[number],
  ): Promise<void> {
    const dueAt = new Date(subscription.nextOrderAt.getTime());

    // Rx auto-refill needs an approved prescription state per order. Until
    // that loop exists the row pauses instead of ordering (commerce.md).
    if (subscription.product.requiresPrescription) {
      await this.pause(
        subscription.id,
        subscription.userId,
        dueAt,
        'prescription_requires_review',
      );
      return;
    }

    if (!subscription.authorizationRef) {
      // No stored method: never charge silently.
      await this.fail(
        subscription.id,
        subscription.userId,
        dueAt,
        'payment_method_required',
        null,
      );
      return;
    }

    // Claim first: the conditional advance is the concurrency guard.
    const advancedTo = firstDueDate(subscription.frequency, new Date());
    if (
      !(await this.subscriptions.claimDue(subscription.id, dueAt, advancedTo))
    ) {
      return;
    }

    const renewal = await this.subscriptions.claimRenewal(
      subscription.id,
      dueAt,
    );
    if (renewal.status === 'succeeded' || renewal.status === 'skipped') {
      // Another worker already billed this period.
      return;
    }

    const policy = moneyPolicyFrom(this.config);
    const unitMinor = toMinor(subscription.variant.price.toString());
    const totals = computeTotals(
      [unitMinor * SUBSCRIPTION_QUANTITY],
      'ship',
      policy,
    );
    const line: PlaceOrderLine = {
      productId: subscription.productId,
      variantId: subscription.variant.id,
      quantity: SUBSCRIPTION_QUANTITY,
      unitPrice: fromMinor(unitMinor),
      lineTotal: fromMinor(unitMinor * SUBSCRIPTION_QUANTITY),
      petId: subscription.petId,
      requiresPrescription: false,
    };

    const user = await this.identity.getUserById(subscription.userId);
    if (!user?.email) {
      await this.fail(
        subscription.id,
        subscription.userId,
        dueAt,
        'missing_owner_email',
        renewal.id,
      );
      return;
    }

    // Deterministic per period + attempt: the provider dedupes a replayed
    // charge, and the order idempotency key stops a duplicate order.
    const periodKey = Math.floor(dueAt.getTime() / 1000);
    const attempt = renewal.attempts;
    const reference = `sub_${subscription.id}_${periodKey}_${attempt}`;
    const orderKey = `sub:${subscription.id}:${dueAt.toISOString()}:${attempt}`;

    let orderId: string;
    try {
      orderId = (
        await this.orders.placeOrder({
          userId: subscription.userId,
          cartId: null, // system order — no cart to convert
          method: 'ship',
          shippingAddress: null,
          totals,
          lines: [line],
          intent: { gateway: this.gateway.name, gatewayPaymentRef: reference },
          idempotencyKey: orderKey,
          reservationExpiresAt: new Date(
            Date.now() + this.config.payments.windowHours * 60 * 60 * 1000,
          ),
        })
      ).orderId;
    } catch (error) {
      if (error instanceof StockConflictError) {
        // "A due row that cannot reserve stock is paused, not ordered."
        await this.subscriptions.markRenewalFailed(
          renewal.id,
          'stock_unavailable',
        );
        await this.pause(
          subscription.id,
          subscription.userId,
          dueAt,
          'stock_unavailable',
        );
        return;
      }
      throw error;
    }

    const payment = await this.payments.findPendingByOrder(orderId);
    if (!payment) {
      await this.cancelAndFail(
        subscription.id,
        subscription.userId,
        dueAt,
        orderId,
        'payment_row_missing',
        renewal.id,
      );
      return;
    }

    let charge: StoredChargeResult;
    try {
      charge = await this.gateway.chargeStoredMethod({
        authorizationRef: subscription.authorizationRef,
        email: user.email,
        amount: totals.grandTotal,
        currency: totals.currency,
        reference,
      });
    } catch (error) {
      await this.cancelAndFail(
        subscription.id,
        subscription.userId,
        dueAt,
        orderId,
        'payment_gateway_unavailable',
        renewal.id,
      );
      this.logger.warn(
        `Subscription ${subscription.id}: charge unavailable — retry scheduled.`,
        error instanceof Error ? error.stack : String(error),
      );
      return;
    }

    if (charge.status === 'failed') {
      await this.cancelAndFail(
        subscription.id,
        subscription.userId,
        dueAt,
        orderId,
        charge.failureReason ?? 'payment_declined',
        renewal.id,
      );
      return;
    }

    const captured = await this.payments.confirmCapture(payment.id, orderId, {
      providerEventId: charge.providerReference,
      authorizationCode: charge.authorizationCode ?? null,
    });
    if (captured.captured) {
      await this.subscriptions.markRenewalSucceeded(renewal.id, orderId);
      await this.subscriptions.recordRenewalSuccess(subscription.id);
      await this.emitSuccess(
        subscription.id,
        subscription.userId,
        orderId,
        payment.id,
        totals,
        captured,
      );
    }
  }

  private async emitSuccess(
    subscriptionId: string,
    userId: string,
    orderId: string,
    paymentId: string,
    totals: { grandTotal: string; currency: string },
    captured: { grantIds: string[]; productIds: string[] },
  ): Promise<void> {
    await this.publish(
      new SubscriptionRenewed(
        {
          subscriptionId,
          orderId,
          userId,
          period: new Date().toISOString(),
        },
        { aggregateType: 'Subscription', aggregateId: subscriptionId },
      ),
    );
    await this.publish(
      new PaymentCaptured(
        {
          orderId,
          paymentId,
          userId,
          amount: totals.grandTotal,
          currency: totals.currency,
          gateway: this.gateway.name,
        },
        { aggregateType: 'Payment', aggregateId: paymentId },
      ),
    );
    if (captured.grantIds.length > 0) {
      await this.publish(
        new DownloadGrantIssued(
          {
            orderId,
            userId,
            grantIds: captured.grantIds,
            productIds: captured.productIds,
          },
          { aggregateType: 'Order', aggregateId: orderId },
        ),
      );
    }
  }

  /** Releases the reserved stock of a failed attempt, then books the failure. */
  private async cancelAndFail(
    subscriptionId: string,
    userId: string,
    dueAt: Date,
    orderId: string,
    reason: string,
    renewalId: string,
  ): Promise<void> {
    await this.payments.cancelOrder(orderId, 'subscription_renewal_failed', [
      'pending_payment',
    ]);
    await this.fail(subscriptionId, userId, dueAt, reason, renewalId);
  }

  /** Pauses immediately (stock/Rx/policy) and emits the owner notifications. */
  private async pause(
    subscriptionId: string,
    userId: string,
    dueAt: Date,
    reason: string,
  ): Promise<void> {
    await this.subscriptions.pauseWithReason(subscriptionId, reason);
    await this.publish(
      new SubscriptionRenewalFailed(
        { subscriptionId, userId, period: dueAt.toISOString(), reason },
        { aggregateType: 'Subscription', aggregateId: subscriptionId },
      ),
    );
    await this.publish(
      new SubscriptionPaused(
        { subscriptionId, userId, reason },
        { aggregateType: 'Subscription', aggregateId: subscriptionId },
      ),
    );
  }

  /**
   * Failure bookkeeping: bump attempts, schedule the next retry from
   * `SUBSCRIPTIONS_RETRY_DAYS`, and pause once the maximum is reached.
   */
  private async fail(
    subscriptionId: string,
    userId: string,
    dueAt: Date,
    reason: string,
    renewalId: string | null,
  ): Promise<void> {
    if (renewalId) {
      await this.subscriptions.markRenewalFailed(renewalId, reason);
    }
    await this.publish(
      new SubscriptionRenewalFailed(
        { subscriptionId, userId, period: dueAt.toISOString(), reason },
        { aggregateType: 'Subscription', aggregateId: subscriptionId },
      ),
    );

    const attempts = await this.subscriptions.currentAttempts(subscriptionId);
    const nextAttempt = attempts + 1;
    if (nextAttempt >= this.config.subscriptions.maxAttempts) {
      await this.subscriptions.pauseWithReason(subscriptionId, reason);
      await this.subscriptions.recordRenewalFailure(subscriptionId, {
        failureReason: reason,
        nextRetryAt: null,
      });
      await this.publish(
        new SubscriptionPaused(
          { subscriptionId, userId, reason },
          { aggregateType: 'Subscription', aggregateId: subscriptionId },
        ),
      );
      return;
    }

    const retryDays = this.config.subscriptions.retryDays;
    const delayDays =
      retryDays[Math.min(nextAttempt - 1, retryDays.length - 1)];
    await this.subscriptions.recordRenewalFailure(subscriptionId, {
      failureReason: reason,
      nextRetryAt: new Date(
        Date.now() + Math.max(1, delayDays ?? 1) * 24 * 60 * 60 * 1000,
      ),
    });
  }

  private async publish(event: IntegrationEvent<unknown>): Promise<void> {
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
