import { Logger } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { IdempotencyStore } from '../../../../shared/idempotency/idempotency.store';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { HandlePaymentWebhookCommand } from '../commands/handle-payment-webhook.command';
import { PaymentWebhookAckDto } from '../dto/commerce.responses.dto';
import {
  DownloadGrantIssued,
  OrderFulfilled,
  PaymentCaptured,
} from '../events/commerce.events';
import { PaymentFailed } from '../events/payment-failed.event';
import { PaymentWebhookRejected } from '../events/payment-webhook-rejected.event';
import { toMinor } from '../money';
import { RefundService } from '../services/refund.service';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';

/**
 * Payment webhook processing (webhooks.yaml, M11): the adapter has already
 * verified the signature and normalised the payload. Here we dedupe by
 * provider event id, check the reference and amount against the stored order
 * (never trusting the provider payload), then apply the transition. Every
 * transition is conditional in the repository, so a replayed or out-of-order
 * event can never capture, cancel, refund, or fulfil twice.
 */
@CommandHandler(HandlePaymentWebhookCommand)
export class HandlePaymentWebhookHandler implements ICommandHandler<HandlePaymentWebhookCommand> {
  private readonly logger = new Logger(HandlePaymentWebhookHandler.name);

  constructor(
    private readonly payments: PaymentRepository,
    private readonly orders: OrderRepository,
    private readonly refunds: RefundService,
    private readonly store: IdempotencyStore,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(
    command: HandlePaymentWebhookCommand,
  ): Promise<PaymentWebhookAckDto> {
    const scope = 'webhook:payments';
    const event = command.event;

    const existing = await this.store.find(scope, event.providerEventId);
    if (existing) {
      if (existing.requestHash !== command.requestHash) {
        this.logger.warn(
          `Payments webhook ${event.providerEventId} replayed with a different payload; acknowledged without processing.`,
        );
      }
      return { received: true, duplicate: true };
    }

    const payment = await this.payments.findByGatewayRef(
      event.paymentReference,
    );
    if (!payment) {
      // Unknown reference: acknowledge (the provider would only retry) and
      // raise an hour-deduped Operations alert.
      this.logger.warn(
        `Payments webhook referenced unknown payment ${event.paymentReference || '(none)'}.`,
      );
      await this.reject('unknown_reference');
      await this.record(scope, command);
      return { received: true, duplicate: false };
    }

    // Payment events must match the stored amount/currency exactly. Refund
    // events carry the refund amount, which the ledger validates separately.
    if (event.type === 'payment_succeeded' || event.type === 'payment_failed') {
      if (this.mismatches(event.amount, event.currency, payment)) {
        this.logger.error(
          `Payments webhook ${event.providerEventId} amount/currency mismatch for ${event.paymentReference}.`,
        );
        await this.reject('amount_mismatch');
        await this.record(scope, command);
        return { received: true, duplicate: false };
      }
    }

    switch (event.type) {
      case 'payment_succeeded': {
        const result = await this.payments.confirmCapture(
          payment.id,
          payment.orderId,
          { providerEventId: event.providerEventId },
        );
        if (result.captured) {
          await this.publishCaptured(payment, result);
          // A digital-only order completes at capture; publish the same fact
          // a staff fulfilment transition would produce.
          const order = await this.orders.findForPayment(payment.orderId);
          if (order?.status === 'fulfilled') {
            await this.publish(
              new OrderFulfilled(
                {
                  orderId: PrefixedId.format('order', payment.orderId),
                  userId: PrefixedId.format('user', payment.userId),
                  method: order.fulfilmentMethod,
                },
                { aggregateType: 'Order', aggregateId: payment.orderId },
              ),
            );
          }
        }
        break;
      }
      case 'payment_failed': {
        const failureCode = event.failureCode ?? 'gateway_declined';
        const failed = await this.payments.failPending(
          payment.id,
          payment.orderId,
          'gateway_declined',
          failureCode,
        );
        if (failed) {
          await this.publish(
            new PaymentFailed(
              {
                paymentId: payment.id,
                orderId: payment.orderId,
                userId: payment.userId,
                failureCode: 'gateway_declined',
              },
              { aggregateType: 'Payment', aggregateId: payment.id },
            ),
          );
        }
        break;
      }
      case 'refund_succeeded':
      case 'refund_failed': {
        await this.refunds.converge(
          event.refundReference ?? null,
          event.paymentReference,
          event.type === 'refund_succeeded',
          event.failureCode ?? null,
        );
        break;
      }
      default: {
        this.logger.warn(
          `Payments webhook: ignoring unsupported event type ${String(event.type)}.`,
        );
        return { received: true, duplicate: false, ignored: true };
      }
    }

    await this.record(scope, command);
    return { received: true, duplicate: false };
  }

  private mismatches(
    amount: string,
    currency: string,
    payment: { amount: string; currency: string },
  ): boolean {
    if (currency && currency !== payment.currency) return true;
    if (amount) {
      try {
        if (toMinor(amount) !== toMinor(payment.amount)) return true;
      } catch {
        return true;
      }
    }
    return false;
  }

  private async publishCaptured(
    payment: {
      id: string;
      orderId: string;
      userId: string;
      gateway: string;
      amount: string;
      currency: string;
    },
    result: { grantIds: string[]; productIds: string[] },
  ): Promise<void> {
    await this.publish(
      new PaymentCaptured(
        {
          orderId: PrefixedId.format('order', payment.orderId),
          paymentId: PrefixedId.format('payment', payment.id),
          userId: PrefixedId.format('user', payment.userId),
          amount: payment.amount,
          currency: payment.currency,
          gateway: payment.gateway,
        },
        { aggregateType: 'Payment', aggregateId: payment.id },
      ),
    );
    if (result.grantIds.length > 0) {
      await this.publish(
        new DownloadGrantIssued(
          {
            orderId: PrefixedId.format('order', payment.orderId),
            userId: PrefixedId.format('user', payment.userId),
            grantIds: result.grantIds,
            productIds: result.productIds,
          },
          { aggregateType: 'Order', aggregateId: payment.orderId },
        ),
      );
    }
  }

  private async reject(reason: string): Promise<void> {
    await this.publish(
      new PaymentWebhookRejected(
        {
          hourBucket: new Date().toISOString().slice(0, 13),
          reason,
        },
        { aggregateType: 'PaymentWebhook' },
      ),
    );
  }

  private async record(
    scope: string,
    command: HandlePaymentWebhookCommand,
  ): Promise<void> {
    await this.store.record({
      scope,
      key: command.event.providerEventId,
      userId: null,
      requestHash: command.requestHash,
      responseStatus: 200,
      responseBody: null,
    });
  }

  private async publish(
    event:
      | PaymentCaptured
      | DownloadGrantIssued
      | PaymentFailed
      | PaymentWebhookRejected
      | OrderFulfilled,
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
