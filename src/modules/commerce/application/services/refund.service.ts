import { Injectable, Logger } from '@nestjs/common';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PaymentGatewayPort } from '../../infrastructure/payment/payment-gateway.port';
import type { RefundResult } from '../../infrastructure/payment/payment-gateway.port';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import {
  PaymentRefundRepository,
  type RefundRow,
} from '../../infrastructure/repositories/payment-refund.repository';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { OrderRefunded } from '../events/commerce.events';
import { dependencyUnavailable, notFound, unprocessable } from '../errors';
import { fromMinor, toMinor } from '../money';
import { OrderRefundDto } from '../dto/commerce.responses.dto';

export interface RefundRequestInput {
  orderId: string;
  amount?: string;
  reason: string;
  restock: boolean;
  requestedBy: string;
  idempotencyKey: string | null;
}

/**
 * Refund ledger writer (M11). The ledger row is created before the provider is
 * called so a timeout never loses the attempt; totals are converged only on a
 * confirmed success. Provider webhooks use the same convergence path, which
 * makes an early webhook and an early API response idempotent.
 */
@Injectable()
export class RefundService {
  private readonly logger = new Logger(RefundService.name);

  constructor(
    private readonly gateway: PaymentGatewayPort,
    private readonly payments: PaymentRepository,
    private readonly refunds: PaymentRefundRepository,
    private readonly orders: OrderRepository,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async request(input: RefundRequestInput): Promise<OrderRefundDto> {
    const order = await this.orders.findForPayment(input.orderId);
    if (!order) throw notFound('Order not found.');

    const captured = await this.payments.findCapturedByOrder(input.orderId);
    if (!captured) {
      throw unprocessable(
        'PAYMENT_NOT_CAPTURED',
        'This order has no captured payment to refund.',
      );
    }

    if (input.idempotencyKey) {
      const existing = await this.refunds.findByIdempotencyKey(
        input.idempotencyKey,
      );
      if (existing) return this.toDto(existing, captured.currency);
    }

    const capturedMinor = toMinor(captured.amount.toString());
    const refundedMinor = toMinor(captured.refundedAmount.toString());
    const pendingMinor = await this.refunds.pendingTotal(captured.id);
    const available = capturedMinor - refundedMinor - pendingMinor;

    const amountMinor = input.amount ? toMinor(input.amount) : available;
    if (amountMinor <= 0 || amountMinor > available) {
      throw unprocessable(
        'REFUND_EXCEEDS_CAPTURED',
        `The refund must be between 0.01 and ${fromMinor(available)} ${captured.currency}.`,
      );
    }

    const refund = await this.refunds.create({
      paymentId: captured.id,
      orderId: input.orderId,
      amount: fromMinor(amountMinor),
      reason: input.reason,
      requestedBy: input.requestedBy,
      idempotencyKey: input.idempotencyKey,
    });

    let result: RefundResult;
    try {
      result = await this.gateway.refund({
        paymentReference: captured.gatewayPaymentRef,
        amount: refund.amount,
        currency: captured.currency,
        reason: input.reason,
        reference: refund.id,
      });
    } catch (error) {
      await this.refunds.markFailed(
        refund.id,
        error instanceof Error ? error.message : 'provider_unavailable',
      );
      throw dependencyUnavailable(
        'The refund could not be confirmed by the payment provider. Please retry.',
      );
    }

    if (result.status === 'failed') {
      await this.refunds.markFailed(
        refund.id,
        result.failureReason ?? 'provider_declined',
      );
      throw dependencyUnavailable(
        'The payment provider declined the refund. Please retry.',
      );
    }

    const converged = await this.refunds.markSucceeded(
      refund.id,
      result.providerReference,
      input.restock,
    );
    if (!converged) {
      // A webhook won the race; return the converged row.
      const latest = await this.refunds.findByProviderRef(
        result.providerReference,
      );
      return this.toDto(latest ?? refund, captured.currency);
    }

    await this.publishRefunded(
      order.userId,
      converged.refund,
      captured.currency,
      converged.full,
    );
    return this.toDto(converged.refund, captured.currency);
  }

  /** Webhook convergence: succeeds/fails the matching ledger row. */
  async converge(
    providerRef: string | null,
    paymentReference: string,
    succeeded: boolean,
    failureReason: string | null = null,
  ): Promise<OrderRefundDto | null> {
    const payment = await this.payments.findByGatewayRef(paymentReference);
    if (!payment) return null;

    let refund = providerRef
      ? await this.refunds.findByProviderRef(providerRef)
      : null;
    if (!refund) {
      refund = await this.refunds.findPendingByPayment(payment.id);
    }
    if (!refund) return null;

    if (!succeeded) {
      await this.refunds.markFailed(
        refund.id,
        failureReason ?? 'provider_declined',
      );
      return this.toDto(
        (await this.refunds.findByProviderRef(providerRef ?? '')) ?? refund,
        payment.currency,
      );
    }

    const converged = await this.refunds.markSucceeded(
      refund.id,
      providerRef ?? refund.providerRef ?? refund.id,
      false,
    );
    if (!converged) {
      return this.toDto(
        (await this.refunds.findByProviderRef(providerRef ?? '')) ?? refund,
        payment.currency,
      );
    }

    const order = await this.orders.findForPayment(converged.refund.orderId);
    if (order) {
      await this.publishRefunded(
        order.userId,
        converged.refund,
        payment.currency,
        converged.full,
      );
    }
    return this.toDto(converged.refund, payment.currency);
  }

  async listByOrder(orderId: string): Promise<OrderRefundDto[]> {
    const rows = await this.refunds.listByOrder(orderId);
    return Promise.all(
      rows.map(async (row) => {
        const payment = await this.payments.findById(row.paymentId);
        return this.toDto(row, payment?.currency ?? 'NGN');
      }),
    );
  }

  private async publishRefunded(
    userId: string,
    refund: RefundRow,
    currency: string,
    full: boolean,
  ): Promise<void> {
    try {
      await this.events.publish(
        new OrderRefunded(
          {
            orderId: PrefixedId.format('order', refund.orderId),
            paymentId: PrefixedId.format('payment', refund.paymentId),
            refundId: PrefixedId.format('orderRefund', refund.id),
            userId: PrefixedId.format('user', userId),
            amount: refund.amount,
            currency,
            full,
          },
          { aggregateType: 'Order', aggregateId: refund.orderId },
        ),
      );
    } catch (error) {
      this.logger.error(
        `Failed to publish OrderRefunded for ${refund.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private toDto(row: RefundRow, currency: string): OrderRefundDto {
    return {
      id: PrefixedId.format('orderRefund', row.id),
      paymentId: PrefixedId.format('payment', row.paymentId),
      orderId: PrefixedId.format('order', row.orderId),
      amount: fromMinor(toMinor(row.amount)),
      currency,
      reason: row.reason,
      status: row.status,
      providerRef: row.providerRef,
      failureReason: row.failureReason,
      requestedBy: PrefixedId.format('user', row.requestedBy),
      createdAt: row.createdAt.toISOString(),
      processedAt: row.processedAt ? row.processedAt.toISOString() : null,
    };
  }
}
