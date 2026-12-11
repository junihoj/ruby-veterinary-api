import { Injectable } from '@nestjs/common';
import { ConversationRepository } from '../../infrastructure/repositories/conversation.repository';
import { HandoffRepository } from '../../infrastructure/repositories/handoff.repository';
import { conversationNotFound, handoffNotFound } from '../errors';
import {
  toInboxConversation,
  type InboxConversationDto,
} from '../dto/inbox.dto';

/** Release a claimed handoff back to the waiting queue (shared API handler). */
@Injectable()
export class ReleaseHandoffHandler {
  constructor(
    private readonly conversations: ConversationRepository,
    private readonly handoffs: HandoffRepository,
  ) {}

  async execute(conversationId: string): Promise<InboxConversationDto> {
    const conversation =
      await this.conversations.findByIdWithInbox(conversationId);
    if (!conversation) throw conversationNotFound();

    const handoff = await this.handoffs.findOpenForConversation(conversationId);
    if (!handoff || handoff.status !== 'claimed') throw handoffNotFound();

    const released = await this.handoffs.release(handoff.id);
    if (!released) throw handoffNotFound();

    await this.conversations.setStatus(conversationId, 'awaiting_handover');
    const refreshed =
      await this.conversations.findByIdWithInbox(conversationId);
    return toInboxConversation(refreshed ?? conversation);
  }
}
