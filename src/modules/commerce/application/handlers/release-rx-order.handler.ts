import { Inject, Logger } from '@nestjs/common';
import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PrescriptionApproved } from '../../../pharmacy-authorisation/application/events/prescription-approved.event';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { PaymentRepository } from '../../infrastructure/repositories/payment.repository';
import { PaymentSessionService } from '../services/payment-session.service';

/**
 * Commerce consumes `PrescriptionApproved` (Flow 4, M11 approve-then-pay).
 * The order moves `awaiting_prescription → awaiting_payment` only once every
 * request on the order is approved; then a hosted-checkout session is issued
 * and the reservation window is extended. A legacy order that was already
 * captured before approval flips straight to `paid` with no second session.
 * A provider outage leaves `awaiting_payment`; the session-retry scan picks it
 * up, so the handler never rolls the order back.
 */
@EventsHandler(PrescriptionApproved)
export class ReleaseRxOrderHandler implements IEventHandler<PrescriptionApproved> {
  private readonly logger = new Logger(ReleaseRxOrderHandler.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly orders: OrderRepository,
    private readonly payments: PaymentRepository,
    private readonly pharmacy: PharmacyFacadePort,
    private readonly sessions: PaymentSessionService,
  ) {}

  async handle(event: PrescriptionApproved): Promise<void> {
    const payload = event.payload;
    const orderId = PrefixedId.tryAnyToUuid(payload.orderId);
    if (!orderId) return;

    // A second request on the same order may still be pending: only the
    // approval that completes the set may move the order.
    if (!(await this.pharmacy.isApproved(orderId))) return;

    const order = await this.orders.findForPayment(orderId);
    if (!order) return;

    // Legacy: the money was captured before approval. Flip to paid; never
    // create a second payment attempt.
    const captured = await this.payments.findCapturedByOrder(orderId);
    if (captured) {
      await this.payments.releaseCapturedHeldOrder(orderId);
      return;
    }

    const reservationExpiresAt = new Date(
      Date.now() + this.config.payments.rxPaymentWindowHours * 60 * 60 * 1000,
    );
    const claimed = await this.payments.markAwaitingPayment(
      orderId,
      reservationExpiresAt,
    );
    if (!claimed) return;

    try {
      await this.sessions.issueForOrder({
        orderId,
        userId: order.userId,
        amount: order.grandTotal.toString(),
        currency: order.currency,
      });
    } catch (error) {
      this.logger.warn(
        `Could not issue the payment session for approved order ${orderId}; awaiting the retry scan.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
