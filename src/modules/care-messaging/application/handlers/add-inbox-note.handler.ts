import { Injectable } from '@nestjs/common';
import { ChatSessionRepository } from '../../infrastructure/repositories/chat-session.repository';
import { ConversationRepository } from '../../infrastructure/repositories/conversation.repository';
import { MessageRepository } from '../../infrastructure/repositories/message.repository';
import { conversationNotFound, validationFailed } from '../errors';
import type { InboxMessageDto } from '../dto/inbox.dto';
import { toInboxMessage } from '../dto/inbox.dto';

export interface AddInboxNoteInput {
  conversationId: string;
  bodyText: string;
  actorUserId: string | null;
}

/**
 * Internal note: stored in the message stream with `frame_type = note` and
 * `visibility = internal`. Never broadcast to the client or mirrored to the
 * provider.
 */
@Injectable()
export class AddInboxNoteHandler {
  constructor(
    private readonly conversations: ConversationRepository,
    private readonly sessions: ChatSessionRepository,
    private readonly messages: MessageRepository,
  ) {}

  async execute(input: AddInboxNoteInput): Promise<InboxMessageDto> {
    const bodyText = input.bodyText?.trim() ?? '';
    if (!bodyText) throw validationFailed('Note text is required.');

    const conversation = await this.conversations.findById(
      input.conversationId,
    );
    if (!conversation) throw conversationNotFound();

    const session = await this.sessions.findActiveByConversation(
      input.conversationId,
      ['handoff'],
    );

    const stored = await this.messages.appendConversationMessage({
      conversationId: input.conversationId,
      sessionId: session?.id ?? null,
      direction: 'outbound',
      senderType: 'staff',
      frameType: 'note',
      bodyText,
      clientType: session?.clientType ?? null,
      senderUserId: input.actorUserId,
      visibility: 'internal',
    });

    return toInboxMessage(stored.message);
  }
}
