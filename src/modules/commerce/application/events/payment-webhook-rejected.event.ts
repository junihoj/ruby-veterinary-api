import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface PaymentWebhookRejectedPayload {
  /** UTC hour bucket; dedupes alert noise while keeping raw bodies out. */
  hourBucket: string;
  reason: string;
}

/**
 * A payment webhook failed signature verification. Published directly (there
 * is no business transaction), never carrying the raw body or signature.
 */
export class PaymentWebhookRejected extends IntegrationEvent<PaymentWebhookRejectedPayload> {
  readonly eventName = 'PaymentWebhookRejected';
}
