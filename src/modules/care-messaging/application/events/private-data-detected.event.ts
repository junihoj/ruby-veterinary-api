import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface PrivateDataDetectedPayload {
  conversationId: string;
  sessionId: string | null;
  messageId: string;
}

/** Deterministic classifier flagged a request for private account data. */
export class PrivateDataDetected extends IntegrationEvent<PrivateDataDetectedPayload> {
  readonly eventName = 'PrivateDataDetected';
}
