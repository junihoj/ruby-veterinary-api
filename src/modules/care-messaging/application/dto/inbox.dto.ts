import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import type { InboxConversationRow } from '../../infrastructure/repositories/conversation.repository';
import type { ChatMessageState } from './chat.types';

export type InboxAdminState = 'bot' | 'waiting' | 'claimed' | 'closed';

export interface InboxHandoffDto {
  id: string;
  status: string;
  provider: string;
  claimedBy: string | null;
  claimedAt: string | null;
  requestedAt: string;
}

export interface InboxConversationDto {
  id: string;
  channel: string;
  state: InboxAdminState;
  rawStatus: string;
  contactName: string | null;
  contactIdentity: string;
  emergencyFlag: boolean;
  lastInboundAt: string;
  lastOutboundAt: string | null;
  lastMessageSeq: number;
  handoff: InboxHandoffDto | null;
  assigneeUserId: string | null;
  sessionStatus: string | null;
  clientType: string | null;
  clientId: string | null;
  userId: string | null;
}

export interface InboxConversationPageDto {
  data: InboxConversationDto[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface InboxMessageDto {
  id: string;
  conversationSeq: number;
  seq: number;
  direction: string;
  senderType: string;
  senderUserId: string | null;
  frameType: string;
  visibility: string;
  body: string;
  createdAt: string;
}

export interface InboxMessagePageDto {
  data: InboxMessageDto[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ListInboxMessagesInput {
  conversationId: string;
  afterSeq: number;
  limit: number;
}

export function adminChannel(channel: string): string {
  return channel === 'web_chat' ? 'web' : channel;
}

export function adminState(row: {
  status: string;
  handoffs: Array<{ status: string }>;
}): InboxAdminState {
  const open = row.handoffs[0]?.status;
  if (row.status === 'closed' || row.status === 'blocked') return 'closed';
  if (row.status === 'human_active' || open === 'claimed') return 'claimed';
  if (row.status === 'awaiting_handover' || open === 'requested') {
    return 'waiting';
  }
  return 'bot';
}

export function toInboxConversation(
  row: InboxConversationRow,
): InboxConversationDto {
  const handoff = row.handoffs[0] ?? null;
  const session = row.chatSessions[0] ?? null;
  return {
    id: PrefixedId.format('conversation', row.id),
    channel: adminChannel(row.channel),
    state: adminState(row),
    rawStatus: row.status,
    contactName: row.contactName,
    contactIdentity: row.contactIdentity,
    emergencyFlag: row.emergencyFlag,
    lastInboundAt: row.lastInboundAt.toISOString(),
    lastOutboundAt: row.lastOutboundAt
      ? row.lastOutboundAt.toISOString()
      : null,
    lastMessageSeq: Number(row.lastMessageSeq),
    handoff: handoff
      ? {
          id: PrefixedId.format('handoff', handoff.id),
          status: handoff.status,
          provider: handoff.provider,
          claimedBy: handoff.claimedBy
            ? PrefixedId.format('user', handoff.claimedBy)
            : null,
          claimedAt: handoff.claimedAt ? handoff.claimedAt.toISOString() : null,
          requestedAt: handoff.requestedAt.toISOString(),
        }
      : null,
    assigneeUserId: handoff?.claimedBy
      ? PrefixedId.format('user', handoff.claimedBy)
      : null,
    sessionStatus: session?.status ?? null,
    clientType: session?.clientType ?? null,
    clientId: row.clientId ? PrefixedId.format('client', row.clientId) : null,
    userId: row.userId ? PrefixedId.format('user', row.userId) : null,
  };
}

export function toInboxMessage(row: ChatMessageState): InboxMessageDto {
  return {
    id: PrefixedId.format('inboxMessage', row.id),
    conversationSeq: row.conversationSeq,
    seq: row.seq,
    direction: row.direction,
    senderType: row.senderType,
    senderUserId: row.senderUserId
      ? PrefixedId.format('user', row.senderUserId)
      : null,
    frameType: row.frameType,
    visibility: row.visibility,
    body: row.bodyText,
    createdAt: row.createdAt.toISOString(),
  };
}
