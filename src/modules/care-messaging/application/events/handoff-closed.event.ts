import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface HandoffClosedPayload {
  handoffId: string;
  conversationId: string;
  reason: string;
}

/** Handoff resolved by staff or by the session sweeper. */
export class HandoffClosed extends IntegrationEvent<HandoffClosedPayload> {
  readonly eventName = 'HandoffClosed';
}
