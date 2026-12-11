import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface HandoffRequestedPayload {
  handoffId: string;
  conversationId: string;
  provider: string;
  reason: string;
}

/** Visitor asked for a human; the handoff row is open in `requested`. */
export class HandoffRequested extends IntegrationEvent<HandoffRequestedPayload> {
  readonly eventName = 'HandoffRequested';
}
