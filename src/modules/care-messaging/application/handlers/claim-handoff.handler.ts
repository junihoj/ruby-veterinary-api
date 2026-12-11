import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { ChatGateway } from '../../infrastructure/gateway/chat.gateway';
import { ChatSessionRepository } from '../../infrastructure/repositories/chat-session.repository';
import { ConversationRepository } from '../../infrastructure/repositories/conversation.repository';
import { HandoffRepository } from '../../infrastructure/repositories/handoff.repository';
import { MessageRepository } from '../../infrastructure/repositories/message.repository';
import { ProviderThreadRepository } from '../../infrastructure/repositories/provider-thread.repository';
import { HandoffAccepted } from '../events/handoff-accepted.event';
import {
  conversationNotFound,
  handoffAlreadyClaimed,
  handoffNotFound,
} from '../errors';
import type { InboxConversationDto } from '../dto/inbox.dto';
import { toInboxConversation } from '../dto/inbox.dto';

export interface ClaimHandoffInput {
  conversationId: string;
  /** App staff user id when claimed through the REST inbox. */
  actorUserId: string | null;
  /** Display name for provider-thread metadata and audit context. */
  actorName?: string | null;
}

export interface ClaimHandoffResult {
  conversation: InboxConversationDto;
  handoffId: string;
  conversationId: string;
}

/**
 * Shared claim handler used by the REST inbox and Telegram `/claim`. One
 * conditional UPDATE decides the winner; losers receive a 409.
 */
@Injectable()
export class ClaimHandoffHandler {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly conversations: ConversationRepository,
    private readonly handoffs: HandoffRepository,
    private readonly sessions: ChatSessionRepository,
    private readonly messages: MessageRepository,
    private readonly providerThreads: ProviderThreadRepository,
    private readonly gateway: ChatGateway,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(input: ClaimHandoffInput): Promise<ClaimHandoffResult> {
    const conversation = await this.conversations.findByIdWithInbox(
      input.conversationId,
    );
    if (!conversation) throw conversationNotFound();

    const handoff = await this.handoffs.findOpenForConversation(
      input.conversationId,
    );
    if (!handoff) throw handoffNotFound();
    if (handoff.status === 'claimed') throw handoffAlreadyClaimed();

    const won = input.actorUserId
      ? await this.handoffs.claim(handoff.id, input.actorUserId)
      : await this.handoffs.claimByProvider(handoff.id);
    if (!won) throw handoffAlreadyClaimed();

    await this.conversations.setStatus(input.conversationId, 'human_active');
    await this.recordProviderClaim(handoff.provider, input);

    const session = await this.sessions.findActiveByConversation(
      input.conversationId,
      ['handoff'],
    );
    if (session) {
      await this.sessions.extendHandoff(session.id, this.handoffExpiry());
      const payload = {
        state: 'accepted' as const,
        ...(input.actorName ? { staffName: input.actorName } : {}),
      };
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
    }

    await this.events.publish(
      new HandoffAccepted(
        {
          handoffId: handoff.id,
          conversationId: input.conversationId,
          actorUserId: input.actorUserId,
        },
        { aggregateType: 'HandoffSession', aggregateId: handoff.id },
      ),
    );

    const refreshed = await this.conversations.findByIdWithInbox(
      input.conversationId,
    );
    return {
      conversation: toInboxConversation(refreshed ?? conversation),
      handoffId: handoff.id,
      conversationId: input.conversationId,
    };
  }

  private async recordProviderClaim(
    provider: string,
    input: ClaimHandoffInput,
  ): Promise<void> {
    if (!input.actorName) return;
    const thread = await this.providerThreads.findByConversation(
      input.conversationId,
      provider,
    );
    if (!thread) return;
    const metadata = (thread.metadata as Record<string, unknown> | null) ?? {};
    await this.providerThreads.updateMetadata(thread.id, {
      ...metadata,
      claimed_by: {
        id: input.actorUserId ?? 'api',
        name: input.actorName,
      },
      claimed_at: new Date().toISOString(),
    });
  }

  private handoffExpiry(): Date {
    return new Date(
      Date.now() + this.config.chat.handoffRetentionHours * 3_600_000,
    );
  }
}
