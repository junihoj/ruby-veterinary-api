import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface ConversationState {
  id: string;
  status: string;
}

export interface InboxConversationRow {
  id: string;
  channel: string;
  status: string;
  contactIdentity: string;
  contactName: string | null;
  clientId: string | null;
  userId: string | null;
  emergencyFlag: boolean;
  lastInboundAt: Date;
  lastOutboundAt: Date | null;
  lastMessageSeq: bigint;
  updatedAt: Date;
  handoffs: Array<{
    id: string;
    status: string;
    provider: string;
    claimedBy: string | null;
    claimedAt: Date | null;
    requestedAt: Date;
    resolvedAt: Date | null;
    closedReason: string | null;
  }>;
  chatSessions: Array<{
    id: string;
    status: string;
    clientType: string;
    expiresAt: Date;
    lastActivityAt: Date;
  }>;
}

export interface ListInboxConversationsInput {
  limit: number;
  cursor?: string;
  state?: 'bot' | 'waiting' | 'claimed' | 'closed';
  assigneeUserId?: string;
  channel?: string;
  search?: string;
  from?: Date;
  to?: Date;
}

const OPEN_HANDOFF = ['requested', 'claimed'];

@Injectable()
export class ConversationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreate(
    channel: string,
    contactIdentity: string,
    contactName?: string | null,
  ): Promise<ConversationState> {
    const now = new Date();
    return this.prisma.conversation.upsert({
      where: { channel_contactIdentity: { channel, contactIdentity } },
      create: {
        channel,
        contactIdentity,
        contactName: contactName ?? null,
        direction: 'inbound',
        status: 'bot_active',
        lastInboundAt: now,
      },
      update: {
        lastInboundAt: now,
        ...(contactName ? { contactName } : {}),
      },
      select: { id: true, status: true },
    });
  }

  async findById(id: string) {
    return this.prisma.conversation.findUnique({ where: { id } });
  }

  async findByIdWithInbox(id: string): Promise<InboxConversationRow | null> {
    return this.prisma.conversation.findUnique({
      where: { id },
      select: this.inboxSelect(),
    });
  }

  async listForInbox(
    input: ListInboxConversationsInput,
  ): Promise<InboxConversationRow[]> {
    const statusFilter = input.state ? this.statusFor(input.state) : undefined;
    const where: Prisma.ConversationWhereInput = {
      ...(statusFilter ? { status: { in: statusFilter } } : {}),
      ...(input.channel
        ? { channel: { in: this.channelAliases(input.channel) } }
        : {}),
      ...(input.assigneeUserId
        ? {
            handoffs: {
              some: { status: 'claimed', claimedBy: input.assigneeUserId },
            },
          }
        : {}),
      ...(input.state === 'bot'
        ? { handoffs: { none: { status: { in: OPEN_HANDOFF } } } }
        : {}),
      ...(input.search
        ? {
            OR: [
              { contactName: { contains: input.search, mode: 'insensitive' } },
              {
                contactIdentity: {
                  contains: input.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
      ...(input.from || input.to
        ? {
            lastInboundAt: {
              ...(input.from ? { gte: input.from } : {}),
              ...(input.to ? { lte: input.to } : {}),
            },
          }
        : {}),
    };

    return this.prisma.conversation.findMany({
      where,
      orderBy: [{ lastInboundAt: 'desc' }, { id: 'desc' }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: this.inboxSelect(),
    });
  }

  async setStatus(id: string, status: string): Promise<void> {
    await this.prisma.conversation.update({
      where: { id },
      data: { status },
    });
  }

  async markEmergency(id: string): Promise<void> {
    await this.prisma.conversation.update({
      where: { id },
      data: { emergencyFlag: true },
    });
  }

  async touchInbound(id: string): Promise<void> {
    await this.prisma.conversation.update({
      where: { id },
      data: { lastInboundAt: new Date() },
    });
  }

  async touchOutbound(id: string): Promise<void> {
    await this.prisma.conversation.update({
      where: { id },
      data: { lastOutboundAt: new Date() },
    });
  }

  channelAliases(channel: string): string[] {
    return channel === 'web' ? ['web', 'web_chat'] : [channel];
  }

  private statusFor(state: string): string[] {
    switch (state) {
      case 'bot':
        return ['bot_active'];
      case 'waiting':
        return ['awaiting_handover'];
      case 'claimed':
        return ['human_active'];
      case 'closed':
        return ['closed', 'blocked'];
      default:
        return [];
    }
  }

  private inboxSelect() {
    return {
      id: true,
      channel: true,
      status: true,
      contactIdentity: true,
      contactName: true,
      clientId: true,
      userId: true,
      emergencyFlag: true,
      lastInboundAt: true,
      lastOutboundAt: true,
      lastMessageSeq: true,
      updatedAt: true,
      handoffs: {
        where: { status: { in: OPEN_HANDOFF } },
        orderBy: { requestedAt: 'desc' as const },
        take: 1,
        select: {
          id: true,
          status: true,
          provider: true,
          claimedBy: true,
          claimedAt: true,
          requestedAt: true,
          resolvedAt: true,
          closedReason: true,
        },
      },
      chatSessions: {
        orderBy: { createdAt: 'desc' as const },
        take: 1,
        select: {
          id: true,
          status: true,
          clientType: true,
          expiresAt: true,
          lastActivityAt: true,
        },
      },
    } satisfies Prisma.ConversationSelect;
  }
}
