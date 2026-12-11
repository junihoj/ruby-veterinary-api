import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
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
import { ChatMessageReceived } from '../events/chat-message-received.event';
import {
  chatSessionExpired,
  conversationNotFound,
  handoffNotOpen,
  validationFailed,
} from '../errors';
import type { InboxMessageDto } from '../dto/inbox.dto';
import { toInboxMessage } from '../dto/inbox.dto';

export interface SendStaffMessageInput {
  conversationId: string;
  bodyText: string;
  actorUserId: string | null;
  actorName: string;
  /** False for Telegram-origin text, so it is not echoed back to Telegram. */
  mirrorToProvider: boolean;
}

export interface SendStaffMessageResult {
  message: InboxMessageDto;
  conversationId: string;
  sessionId: string;
}

/**
 * Shared staff reply handler. Persists once, broadcasts one WebSocket frame,
 * mirrors to the provider when needed, extends the handoff TTL, and emits
 * `ChatMessageReceived` with ids only.
 */
@Injectable()
export class SendStaffMessageHandler {
  private readonly logger = new Logger(SendStaffMessageHandler.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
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

  async execute(input: SendStaffMessageInput): Promise<SendStaffMessageResult> {
    const bodyText = input.bodyText?.trim() ?? '';
    if (!bodyText) throw validationFailed('Message text is required.');

    const conversation = await this.conversations.findById(
      input.conversationId,
    );
    if (!conversation) throw conversationNotFound();

    const handoff = await this.handoffs.findOpenForConversation(
      input.conversationId,
    );
    if (!handoff) throw handoffNotOpen();

    const session = await this.sessions.findActiveByConversation(
      input.conversationId,
      ['handoff'],
    );
    if (!session) throw chatSessionExpired();

    const stored = await this.messages.appendConversationMessage({
      conversationId: input.conversationId,
      sessionId: session.id,
      direction: 'outbound',
      senderType: 'staff',
      frameType: 'staff_message',
      bodyText,
      clientType: session.clientType,
      senderUserId: input.actorUserId,
      visibility: 'client',
    });

    this.gateway.broadcastToSession(session.id, {
      seq: stored.seq,
      type: 'staff_message',
      text: bodyText,
      senderName: input.actorName,
    });

    if (handoff.status === 'requested') {
      await this.conversations.setStatus(input.conversationId, 'human_active');
    }
    await this.conversations.touchOutbound(input.conversationId);
    await this.sessions.extendHandoff(session.id, this.handoffExpiry());

    if (input.mirrorToProvider) {
      await this.mirror(handoff.provider, input.conversationId, bodyText);
    }

    await this.events.publish(
      new ChatMessageReceived(
        {
          messageId: stored.message.id,
          conversationId: input.conversationId,
          sessionId: session.id,
          direction: 'outbound',
          senderType: 'staff',
          frameType: 'staff_message',
          conversationSeq: stored.conversationSeq,
        },
        { aggregateType: 'InboxMessage', aggregateId: stored.message.id },
      ),
    );

    return {
      message: toInboxMessage(stored.message),
      conversationId: input.conversationId,
      sessionId: session.id,
    };
  }

  private async mirror(
    provider: string,
    conversationId: string,
    bodyText: string,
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
      await this.provider.sendMessage(ref, bodyText);
    } catch (error) {
      // The admin reply is persisted; provider failure is a degradation.
      this.logger.warn(
        `Provider mirror failed for ${conversationId}: ${(error as Error).message}`,
      );
    }
  }

  private handoffExpiry(): Date {
    return new Date(
      Date.now() + this.config.chat.handoffRetentionHours * 3_600_000,
    );
  }
}
