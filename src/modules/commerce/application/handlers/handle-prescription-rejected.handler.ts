import { Logger } from '@nestjs/common';
import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PrescriptionRejected } from '../../../pharmacy-authorisation/application/events/prescription-rejected.event';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { OrderCancelled } from '../events/commerce.events';
import { RefundService } from '../services/refund.service';

/**
 * Commerce consumes `PrescriptionRejected` (Flow 4 / api-specification
 * Pharmacy rules): the held order is cancelled, its reserved stock released,
 * and a legacy pre-approval capture refunded through the ledger (M11 never
 * charges before approval, so normally nothing was captured). The guarded
 * cancel makes re-delivered events no-ops. A rejection after approval is also
 * handled here: `awaiting_payment` is cancelled rather than moved to paid.
 */
@EventsHandler(PrescriptionRejected)
export class HandlePrescriptionRejectedHandler implements IEventHandler<PrescriptionRejected> {
  private readonly logger = new Logger(HandlePrescriptionRejectedHandler.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly payments: PaymentRepository,
    private readonly refunds: RefundService,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async handle(event: PrescriptionRejected): Promise<void> {
    const payload = event.payload;
    const orderId = PrefixedId.tryAnyToUuid(payload.orderId);
    if (!orderId) return;

    const order = await this.orders.findForPayment(orderId);
    if (!order) return;

    const captured = await this.payments.findCapturedByOrder(orderId);
    if (captured) {
      const requestedBy =
        PrefixedId.tryAnyToUuid(payload.veterinarianUserId) ??
        PrefixedId.tryAnyToUuid(payload.ownerUserId) ??
        order.userId;
      // Refund before cancelling so a provider outage retries the whole event
      // rather than leaving a cancelled order with unreturned money.
      await this.refunds.request({
        orderId,
        reason: 'prescription_rejected',
        restock: true,
        requestedBy,
        idempotencyKey: `rx-reject-refund:${orderId}`,
      });
    }

    const result = await this.payments.cancelOrder(
      orderId,
      'prescription_rejected',
      ['awaiting_prescription', 'awaiting_payment', 'pending_payment'],
    );
    if (result.cancelled) {
      await this.publishCancelled(order.userId, orderId);
    }
  }

  private async publishCancelled(
    userId: string,
    orderId: string,
  ): Promise<void> {
    try {
      await this.events.publish(
        new OrderCancelled(
          {
            orderId: PrefixedId.format('order', orderId),
            userId: PrefixedId.format('user', userId),
            reason: 'prescription_rejected',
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
