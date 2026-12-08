import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface AlertRaisedPayload {
  alertType: 'notification_delivery_dead';
  severity: 'warning';
  source: 'notifications';
  deliveryId: string;
  templateId: string;
  correlationType: string | null;
  correlationId: string | null;
  message: string;
}

/**
 * Operations-facing signal for a terminal delivery failure. M10 owns the
 * dashboard/alert lifecycle; M9 only raises the durable event.
 */
export class AlertRaised extends IntegrationEvent<AlertRaisedPayload> {
  readonly eventName = 'AlertRaised';
}
