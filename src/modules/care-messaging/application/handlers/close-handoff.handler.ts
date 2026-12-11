import { Inject, Injectable, Logger } from '@nestjs/common';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { ChatGateway } from '../../infrastructure/gateway/chat.gateway';
import { ChatSessionRepository } from '../../infrastructure/repositories/chat-session.repository';
import { ConversationRepository } from '../../infrastructure/repositories/conversation.repository';
import { HandoffRepository } from '../../infrastructure/repositories/handoff.repository';
import { MessageRepository } from '../../infrastructure/repositories/message.repository';
import { ProviderThreadRepository } from '../../infrastructure/repositories/provider-thread.repository';
import {
  MessagingProviderPort,
  type ProviderThreadRef,
} from '../ports/messaging-provider-port';
import { HandoffClosed } from '../events/handoff-closed.event';
import { conversationNotFound } from '../errors';
import {
  toInboxConversation,
  type InboxConversationDto,
} from '../dto/inbox.dto';

export interface CloseHandoffInput {
  conversationId: string;
  reason?: string;
  /** False when the caller replies in-topic before closing the provider thread. */
  closeProviderThread?: boolean;
}

/**
 * Shared close handler: resolves the handoff, closes the visitor session and
 * conversation, emits `HandoffClosed`, and closes the provider topic. Used by
 * both the REST inbox and Telegram `/close`.
 */
@Injectable()
export class CloseHandoffHandler {
  private readonly logger = new Logger(CloseHandoffHandler.name);

  constructor(
    private readonly conversations: ConversationRepository,
    private readonly handoffs: HandoffRepository,
    private readonly sessions: ChatSessionRepository,
    private readonly messages: MessageRepository,
    private readonly providerThreads: ProviderThreadRepository,
    private readonly gateway: ChatGateway,
    private readonly events: IntegrationEventPublisher,
    @Inject(MessagingProviderPort)
    private readonly provider: MessagingProviderPort,
  ) {}

  async execute(input: CloseHandoffInput): Promise<InboxConversationDto> {
    const conversation = await this.conversations.findByIdWithInbox(
      input.conversationId,
    );
    if (!conversation) throw conversationNotFound();

    const handoff = await this.handoffs.findOpenForConversation(
      input.conversationId,
    );
    const reason = input.reason?.trim() || 'staff_closed';

    if (handoff) {
      await this.handoffs.resolve(handoff.id, reason);
      await this.conversations.setStatus(input.conversationId, 'closed');

      const session = await this.sessions.findActiveByConversation(
        input.conversationId,
        ['handoff'],
      );
      if (session) {
        const payload = { state: 'closed' as const };
        const stored = await this.messages.appendConversationMessage({
          conversationId: input.conversationId,
          sessionId: session.id,
          direction: 'outbound',
          senderType: 'system',
          frameType: 'handoff',
          bodyText: JSON.stringify(payload),
          clientType: session.clientType,
          visibility: 'client',
        });
        this.gateway.broadcastToSession(session.id, {
          seq: stored.seq,
          type: 'handoff',
          ...payload,
        });
        await this.sessions.markClosed(session.id);
      }

      await this.events.publish(
        new HandoffClosed(
          {
            handoffId: handoff.id,
            conversationId: input.conversationId,
            reason,
          },
          { aggregateType: 'HandoffSession', aggregateId: handoff.id },
        ),
      );

      if (input.closeProviderThread !== false) {
        await this.closeProviderThread(input.conversationId, handoff.provider);
      }
    } else {
      // Idempotent close: an already-closed conversation stays closed.
      await this.conversations.setStatus(input.conversationId, 'closed');
    }

    const refreshed = await this.conversations.findByIdWithInbox(
      input.conversationId,
    );
    return toInboxConversation(refreshed ?? conversation);
  }

  private async closeProviderThread(
    conversationId: string,
    provider: string,
  ): Promise<void> {
    if (!this.provider.isConfigured()) return;
    try {
      const thread = await this.providerThreads.findByConversation(
        conversationId,
        provider,
      );
      if (!thread) return;
      const ref: ProviderThreadRef = {
        provider: thread.provider,
        threadId: thread.providerThreadId,
        metadata: (thread.metadata as Record<string, unknown> | null) ?? {},
      };
      await this.provider.closeThread(ref);
    } catch (error) {
      this.logger.warn(
        `Failed to close provider thread for ${conversationId}: ${(error as Error).message}`,
      );
    }
  }
}
