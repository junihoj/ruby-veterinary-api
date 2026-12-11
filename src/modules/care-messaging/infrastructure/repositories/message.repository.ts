import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { Prisma } from '../../../../generated/prisma/client';
import type { InboxMessage } from '../../../../generated/prisma/client';
import type { CitationDto } from '../../../ai-assistant/application/ports/ai-assistant-port';
import type {
  AppendChatMessageInput,
  ChatMessageState,
} from '../../application/dto/chat.types';

export interface AppendConversationMessageInput {
  conversationId: string;
  sessionId?: string | null;
  direction: 'inbound' | 'outbound';
  senderType: 'visitor' | 'owner' | 'bot' | 'staff' | 'system';
  frameType: 'token' | 'staff_message' | 'handoff' | 'system' | 'note';
  bodyText: string;
  clientType?: string | null;
  citations?: CitationDto[] | null;
  requestId?: string | null;
  senderUserId?: string | null;
  visibility?: 'client' | 'internal';
  /** Explicit dedupe key (provider bridge retries); otherwise generated. */
  dedupeKey?: string;
}

export interface AppendedConversationMessage {
  message: ChatMessageState;
  seq: number;
  conversationSeq: number;
}

@Injectable()
export class MessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  private map(row: InboxMessage): ChatMessageState {
    return {
      id: row.id,
      seq: Number(row.seq ?? 0),
      conversationSeq: Number(row.conversationSeq ?? 0),
      direction: row.direction,
      senderType: row.senderType,
      frameType: row.frameType ?? 'token',
      visibility: row.visibility,
      senderUserId: row.senderUserId,
      bodyText: row.bodyText,
      citations: Array.isArray(row.citations)
        ? (row.citations as unknown as CitationDto[])
        : null,
      createdAt: row.createdAt,
    };
  }

  /**
   * Allocates the next per-session `seq` (client replay order) and the
   * conversation-level `conversationSeq` (shared admin stream) in one
   * transaction. The two UPDATE row locks totally order concurrent writers.
   */
  private async appendTx(
    input: AppendConversationMessageInput,
  ): Promise<AppendedConversationMessage> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      let seq = 0;
      if (input.sessionId) {
        const updated = await tx.chatSession.update({
          where: { id: input.sessionId },
          data: { lastSeq: { increment: 1 }, lastActivityAt: now },
          select: { lastSeq: true },
        });
        seq = Number(updated.lastSeq);
      }

      const conversation = await tx.conversation.update({
        where: { id: input.conversationId },
        data: { lastMessageSeq: { increment: 1 } },
        select: { lastMessageSeq: true },
      });
      const conversationSeq = Number(conversation.lastMessageSeq);

      const row = await tx.inboxMessage.create({
        data: {
          conversationId: input.conversationId,
          sessionId: input.sessionId ?? null,
          seq: input.sessionId ? BigInt(seq) : null,
          conversationSeq: BigInt(conversationSeq),
          direction: input.direction,
          senderType: input.senderType,
          frameType: input.frameType,
          visibility: input.visibility ?? 'client',
          senderUserId: input.senderUserId ?? null,
          bodyText: input.bodyText,
          clientType: input.clientType ?? null,
          requestId: input.requestId ?? null,
          dedupeKey:
            input.dedupeKey ??
            `chat:${input.sessionId ?? input.conversationId}:${conversationSeq}`,
          status: 'sent',
          ...(input.citations
            ? {
                citations: input.citations as unknown as Prisma.InputJsonValue,
              }
            : {}),
        },
      });
      return {
        message: this.map(row),
        seq,
        conversationSeq,
      };
    });
  }

  async append(
    input: AppendChatMessageInput,
  ): Promise<{ message: ChatMessageState; seq: number }> {
    const result = await this.appendTx(input);
    return { message: result.message, seq: result.seq };
  }

  /** Admin/staff persistence (reply, note, handoff frames) with no reply body echo. */
  appendConversationMessage(
    input: AppendConversationMessageInput,
  ): Promise<AppendedConversationMessage> {
    return this.appendTx(input);
  }

  async updateBody(
    id: string,
    bodyText: string,
    citations?: CitationDto[],
  ): Promise<void> {
    await this.prisma.inboxMessage.update({
      where: { id },
      data: {
        bodyText,
        ...(citations
          ? { citations: citations as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
  }

  async replay(
    sessionId: string,
    afterSeq: number,
    since: Date,
  ): Promise<ChatMessageState[]> {
    const rows = await this.prisma.inboxMessage.findMany({
      where: {
        sessionId,
        seq: { gt: BigInt(afterSeq) },
        createdAt: { gt: since },
        visibility: 'client',
      },
      orderBy: { seq: 'asc' },
    });
    return rows.map((row) => this.map(row));
  }

  /** Admin thread read ordered by the shared conversation sequence. */
  async listByConversation(
    conversationId: string,
    afterSeq: number,
    limit: number,
  ): Promise<ChatMessageState[]> {
    const rows = await this.prisma.inboxMessage.findMany({
      where: {
        conversationId,
        conversationSeq: { gt: BigInt(afterSeq) },
      },
      orderBy: { conversationSeq: 'asc' },
      take: limit,
    });
    return rows.map((row) => this.map(row));
  }

  async count(sessionId: string): Promise<number> {
    return this.prisma.inboxMessage.count({ where: { sessionId } });
  }

  /** Most recent visitor text, used for the Telegram handoff intro. */
  async lastVisitorText(sessionId: string): Promise<string | null> {
    const row = await this.prisma.inboxMessage.findFirst({
      where: {
        sessionId,
        senderType: { in: ['visitor', 'owner'] },
        frameType: 'token',
        visibility: 'client',
      },
      orderBy: { seq: 'desc' },
    });
    return row?.bodyText.trim() || null;
  }
}
