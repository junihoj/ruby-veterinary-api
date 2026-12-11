import { Injectable } from '@nestjs/common';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { MessageRepository } from '../../infrastructure/repositories/message.repository';
import {
  ConversationRepository,
  type ListInboxConversationsInput,
} from '../../infrastructure/repositories/conversation.repository';
import {
  toInboxConversation,
  toInboxMessage,
  type InboxConversationDto,
  type InboxConversationPageDto,
  type InboxMessagePageDto,
} from '../dto/inbox.dto';
import { conversationNotFound } from '../errors';

/**
 * Shared inbox reads (M10). Conversations are `channel + contact_identity`
 * threads; the admin state is derived from the conversation status and the
 * open handoff, and the message stream is ordered by `conversation_seq`.
 */
@Injectable()
export class InboxQueryService {
  constructor(
    private readonly conversations: ConversationRepository,
    private readonly messages: MessageRepository,
  ) {}

  async listConversations(
    input: ListInboxConversationsInput,
  ): Promise<InboxConversationPageDto> {
    const rows = await this.conversations.listForInbox(input);
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const last = page[page.length - 1];
    return {
      data: page.map(toInboxConversation),
      nextCursor:
        hasMore && last ? PrefixedId.format('conversation', last.id) : null,
      hasMore,
    };
  }

  async getConversation(id: string): Promise<InboxConversationDto> {
    const row = await this.conversations.findByIdWithInbox(id);
    if (!row) throw conversationNotFound();
    return toInboxConversation(row);
  }

  async listMessages(
    conversationId: string,
    afterSeq: number,
    limit: number,
  ): Promise<InboxMessagePageDto> {
    const rows = await this.messages.listByConversation(
      conversationId,
      afterSeq,
      limit + 1,
    );
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      data: page.map(toInboxMessage),
      nextCursor:
        hasMore && page.length > 0
          ? String(page[page.length - 1].conversationSeq)
          : null,
      hasMore,
    };
  }
}
