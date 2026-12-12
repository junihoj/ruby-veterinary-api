import { Injectable, Logger } from '@nestjs/common';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { OrderCancelled } from '../events/commerce.events';
import { notFound, stateConflict } from '../errors';
import { RefundService } from './refund.service';
import { OrderRefundDto } from '../dto/commerce.responses.dto';

export interface CancelOrderInput {
  orderId: string;
  reason: string;
  restock: boolean;
  requestedBy: string;
  idempotencyKey: string | null;
}

export interface CancelOrderResult {
  cancelled: boolean;
  refund: OrderRefundDto | null;
}

const CANCELLABLE_UNPAID = [
  'pending_payment',
  'awaiting_prescription',
  'awaiting_payment',
] as const;

/**
 * Order cancellation (M11): unpaid orders release their reservation; paid or
 * fulfilling orders go through the refund ledger, and fulfilled orders are
 * refused (use a refund instead). Repeats are idempotent.
 */
@Injectable()
export class CancelOrderService {
  private readonly logger = new Logger(CancelOrderService.name);

  constructor(
    private readonly payments: PaymentRepository,
    private readonly orders: OrderRepository,
    private readonly refunds: RefundService,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async cancel(input: CancelOrderInput): Promise<CancelOrderResult> {
    const order = await this.orders.findForPayment(input.orderId);
    if (!order) throw notFound('Order not found.');

    if (order.status === 'cancelled' || order.status === 'refunded') {
      return { cancelled: false, refund: null };
    }
    if (order.status === 'fulfilled') {
      throw stateConflict(
        'ORDER_NOT_CANCELLABLE',
        'A fulfilled order cannot be cancelled. Issue a refund instead.',
      );
    }

    if (order.status === 'paid' || order.status === 'fulfilling') {
      const refund = await this.refunds.request({
        orderId: input.orderId,
        reason: input.reason,
        restock: input.restock,
        requestedBy: input.requestedBy,
        idempotencyKey: input.idempotencyKey,
      });
      const cancelResult = await this.payments.cancelOrder(
        input.orderId,
        input.reason,
        ['paid', 'fulfilling'],
        input.restock,
      );
      if (cancelResult.cancelled) {
        await this.publishCancelled(order.userId, input.orderId, input.reason);
      }
      return { cancelled: true, refund };
    }

    const result = await this.payments.cancelOrder(
      input.orderId,
      input.reason,
      [...CANCELLABLE_UNPAID],
      input.restock,
    );
    if (result.cancelled) {
      await this.publishCancelled(order.userId, input.orderId, input.reason);
    }
    return { cancelled: result.cancelled, refund: null };
  }

  async publishCancelled(
    userId: string,
    orderId: string,
    reason: string,
  ): Promise<void> {
    try {
      await this.events.publish(
        new OrderCancelled(
          {
            orderId: PrefixedId.format('order', orderId),
            userId: PrefixedId.format('user', userId),
            reason,
          },
          { aggregateType: 'Order', aggregateId: orderId },
        ),
      );
    } catch (error) {
      this.logger.error(
        `Failed to publish OrderCancelled for ${orderId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
