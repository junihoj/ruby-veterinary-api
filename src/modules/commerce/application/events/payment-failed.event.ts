import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface PaymentFailedPayload {
  paymentId: string;
  orderId: string;
  userId: string;
  failureCode: string;
}

/** Provider reported `payment_intent.payment_failed`; the order is cancelled. */
export class PaymentFailed extends IntegrationEvent<PaymentFailedPayload> {
  readonly eventName = 'PaymentFailed';
}
