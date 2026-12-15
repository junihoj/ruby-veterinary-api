import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/** CareMessaging privacy reads/actions and retention cleanup (M14). */
@Injectable()
export class CareMessagingAccountDataRepository {
  constructor(private readonly prisma: PrismaService) {}

  async exportByUserId(userId: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        messages: {
          where: { visibility: 'client' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            direction: true,
            senderType: true,
            frameType: true,
            bodyText: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    return {
      conversations: conversations.map((conversation) => ({
        id: conversation.id,
        channel: conversation.channel,
        status: conversation.status,
        contactName: conversation.contactName,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString(),
        messages: conversation.messages.map((message) => ({
          id: message.id,
          direction: message.direction,
          senderType: message.senderType,
          frameType: message.frameType,
          bodyText: message.bodyText,
          status: message.status,
          createdAt: message.createdAt.toISOString(),
        })),
      })),
    };
  }

  /** Deletes user-linked chat data (conversations, messages, sessions, etc.). */
  async deleteForUser(
    userId: string,
  ): Promise<{ conversationsDeleted: number }> {
    const conversations = await this.prisma.conversation.findMany({
      where: { userId },
      select: { id: true },
    });
    const ids = conversations.map((conversation) => conversation.id);
    if (ids.length === 0) return { conversationsDeleted: 0 };
    await this.deleteConversations(ids);
    return { conversationsDeleted: ids.length };
  }

  async purgeOlderThan(
    cutoff: Date,
    now = new Date(),
    batchSize = 100,
  ): Promise<number> {
    let total = 0;
    for (;;) {
      const eligible = await this.prisma.conversation.findMany({
        where: {
          updatedAt: { lt: cutoff },
          status: { notIn: ['awaiting_handover', 'human_active'] },
          handoffs: { none: { status: { in: ['requested', 'claimed'] } } },
          chatSessions: {
            none: { status: 'active', expiresAt: { gt: now } },
          },
        },
        select: { id: true },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        take: batchSize,
      });
      if (eligible.length === 0) break;
      const ids = eligible.map((row) => row.id);
      await this.deleteConversations(ids);
      total += ids.length;
      if (eligible.length < batchSize) break;
    }
    return total;
  }

  private async deleteConversations(ids: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.inboxMessage.deleteMany({
        where: { conversationId: { in: ids } },
      });
      await tx.chatSession.deleteMany({
        where: { conversationId: { in: ids } },
      });
      await tx.providerThread.deleteMany({
        where: { conversationId: { in: ids } },
      });
      await tx.handoffSession.deleteMany({
        where: { conversationId: { in: ids } },
      });
      await tx.conversationMenuState.deleteMany({
        where: { conversationId: { in: ids } },
      });
      await tx.conversation.deleteMany({ where: { id: { in: ids } } });
    });
  }
}
