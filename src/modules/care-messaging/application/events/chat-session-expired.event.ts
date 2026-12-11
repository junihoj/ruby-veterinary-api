import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface ChatSessionExpiredPayload {
  sessionId: string;
  conversationId: string;
  wasHandoff: boolean;
}

/** Session TTL elapsed; transcript rows were removed. */
export class ChatSessionExpired extends IntegrationEvent<ChatSessionExpiredPayload> {
  readonly eventName = 'ChatSessionExpired';
}
