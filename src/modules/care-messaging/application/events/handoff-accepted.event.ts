import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface HandoffAcceptedPayload {
  handoffId: string;
  conversationId: string;
  /** App staff user id when claimed through the REST inbox. */
  actorUserId: string | null;
}

/** Exactly one staff caller claimed the handoff. */
export class HandoffAccepted extends IntegrationEvent<HandoffAcceptedPayload> {
  readonly eventName = 'HandoffAccepted';
}
