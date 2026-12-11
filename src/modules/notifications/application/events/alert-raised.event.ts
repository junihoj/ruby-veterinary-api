import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface AlertRaisedPayload {
  /** Set when Operations persisted the alert; self-origin consumer ignores it. */
  alertId?: string;
  type?: string;
  severity?: AlertSeverity;
  sourceType?: string;
  sourceId?: string;
  title?: string;
  summary?: string;
  /** Origin context (`operations`, `notifications`, ...). */
  source?: string;

  // M9 notification delivery fields (retained for the dead-letter producer).
  alertType?: string;
  deliveryId?: string;
  templateId?: string;
  correlationType?: string | null;
  correlationId?: string | null;
  message?: string;
}

/**
 * Operations-facing signal for a durable alert. Operations persists every
 * newly raised alert and emits this event; the same consumer maps
 * notification dead-letters (`deliveryId`, `alertType`) to `notification_dead`.
 *
 * The event never carries message bodies, webhook bodies, or credentials.
 */
export class AlertRaised extends IntegrationEvent<AlertRaisedPayload> {
  readonly eventName = 'AlertRaised';
}
