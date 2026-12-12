import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface SubscriptionRenewalFailedPayload {
  subscriptionId: string;
  userId: string;
  /** Due period (ISO timestamp of the claimed `next_order_at`). */
  period: string;
  reason: string;
}

/** A due auto-refill could not be served (stock, gateway, or policy). */
export class SubscriptionRenewalFailed extends IntegrationEvent<SubscriptionRenewalFailedPayload> {
  readonly eventName = 'SubscriptionRenewalFailed';
}
