import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface ChatMessageReceivedPayload {
  messageId: string;
  conversationId: string;
  sessionId: string | null;
  direction: string;
  senderType: string;
  frameType: string;
  conversationSeq: number;
}

/**
 * Client-visible message persisted (inbound or staff reply). Ids only: message
 * bodies never enter the outbox or another context's tables.
 */
export class ChatMessageReceived extends IntegrationEvent<ChatMessageReceivedPayload> {
  readonly eventName = 'ChatMessageReceived';
}
