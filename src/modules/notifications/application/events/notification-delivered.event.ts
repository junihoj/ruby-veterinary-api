import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export type NotificationDeliveryStatus = 'sent' | 'dead' | 'suppressed';

export interface NotificationDeliveredPayload {
  deliveryId: string;
  templateId: string;
  toAddress: string;
  status: NotificationDeliveryStatus;
  providerMessageId: string | null;
  correlationType: string | null;
  correlationId: string | null;
  error: string | null;
}

/**
 * Emitted only after a transport result (or a terminal dead/suppressed state).
 * A queued row never claims delivery; Care Coordination uses `sent` to flip its
 * form-alert rows to delivered.
 */
export class NotificationDelivered extends IntegrationEvent<NotificationDeliveredPayload> {
  readonly eventName = 'NotificationDelivered';
}
