import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface EmergencyDetectedPayload {
  conversationId: string;
  sessionId: string | null;
  messageId: string;
}

/** Deterministic classifier flagged a possible emergency. */
export class EmergencyDetected extends IntegrationEvent<EmergencyDetectedPayload> {
  readonly eventName = 'EmergencyDetected';
}
