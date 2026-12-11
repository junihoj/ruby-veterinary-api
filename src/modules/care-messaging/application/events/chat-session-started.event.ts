import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface ChatSessionStartedPayload {
  sessionId: string;
  conversationId: string;
  clientType: string;
}

/** Web/mobile chat session opened (ids only; no transcript content). */
export class ChatSessionStarted extends IntegrationEvent<ChatSessionStartedPayload> {
  readonly eventName = 'ChatSessionStarted';
}
