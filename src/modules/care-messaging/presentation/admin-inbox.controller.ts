import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
  type AuthUser,
} from '../../../shared/cross-cutting/decorators';
import { parseCursor, toLimit } from '../../../shared/cross-cutting/pagination';
import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import {
  AddInboxNoteDto,
  CloseInboxConversationDto,
  SendInboxMessageDto,
} from '../application/dto/inbox.requests.dto';
import {
  type InboxConversationDto,
  type InboxConversationPageDto,
  type InboxMessageDto,
  type InboxMessagePageDto,
} from '../application/dto/inbox.dto';
import { AddInboxNoteHandler } from '../application/handlers/add-inbox-note.handler';
import { ClaimHandoffHandler } from '../application/handlers/claim-handoff.handler';
import { CloseHandoffHandler } from '../application/handlers/close-handoff.handler';
import { ReleaseHandoffHandler } from '../application/handlers/release-handoff.handler';
import { SendStaffMessageHandler } from '../application/handlers/send-staff-message.handler';
import { InboxQueryService } from '../application/queries/inbox.query';

const STATES = new Set(['bot', 'waiting', 'claimed', 'closed']);
const CHANNELS = new Set(['web', 'web_chat', 'telegram', 'whatsapp']);

/**
 * Provider-neutral shared inbox (M10). The same application handlers serve the
 * Telegram webhook, so the REST and Telegram surfaces cannot diverge. Reads use
 * `ops:read`; writes use `ops:inbox` and are audited by the global interceptor.
 */
@Controller('admin/inbox/conversations')
@ApiTags('Operations')
@ApiBearerAuth()
export class AdminInboxController {
  constructor(
    private readonly inbox: InboxQueryService,
    private readonly claimHandoff: ClaimHandoffHandler,
    private readonly releaseHandoff: ReleaseHandoffHandler,
    private readonly closeHandoff: CloseHandoffHandler,
    private readonly sendStaffMessage: SendStaffMessageHandler,
    private readonly addNote: AddInboxNoteHandler,
  ) {}

  @Get()
  @Requires({ permissions: ['ops:read'] })
  @ApiOperation({
    operationId: 'listInboxConversations',
    summary: 'Shared inbox conversations with state and assignee filters',
  })
  @ApiOkResponse({ description: 'Conversation page, newest activity first.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - bad filter.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:read.' })
  @ApiQuery({
    name: 'state',
    required: false,
    description: 'bot|waiting|claimed|closed',
  })
  @ApiQuery({ name: 'assignee', required: false, description: 'usr_...' })
  @ApiQuery({
    name: 'channel',
    required: false,
    description: 'web|telegram|whatsapp',
  })
  @ApiQuery({ name: 'search', required: false, description: 'Name or contact' })
  @ApiQuery({ name: 'from', required: false, description: 'ISO timestamp' })
  @ApiQuery({ name: 'to', required: false, description: 'ISO timestamp' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1-100, default 20',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'cnv_... cursor' })
  async list(
    @Query('state') state?: string,
    @Query('assignee') assignee?: string,
    @Query('channel') channel?: string,
    @Query('search') search?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: InboxConversationPageDto['data'];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    if (state && !STATES.has(state)) {
      throw invalid('state');
    }
    if (channel && !CHANNELS.has(channel)) {
      throw invalid('channel');
    }
    const pageLimit = toLimit(limit);
    const result = await this.inbox.listConversations({
      limit: pageLimit,
      cursor: parseCursor(cursor),
      ...(state
        ? { state: state as 'bot' | 'waiting' | 'claimed' | 'closed' }
        : {}),
      ...(assignee ? { assigneeUserId: this.parseId(assignee) } : {}),
      ...(channel ? { channel } : {}),
      ...(search ? { search } : {}),
      ...(from ? { from: this.parseDate(from) } : {}),
      ...(to ? { to: this.parseDate(to) } : {}),
    });
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get(':id')
  @Requires({ permissions: ['ops:read'] })
  @ApiOperation({
    operationId: 'getInboxConversation',
    summary: 'Conversation detail with handoff, assignee, and client link',
  })
  @ApiOkResponse({ description: 'Conversation detail.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:read.' })
  @ApiNotFoundResponse({ description: 'CONVERSATION_NOT_FOUND.' })
  get(@Param('id') id: string): Promise<InboxConversationDto> {
    return this.inbox.getConversation(this.parseId(id));
  }

  @Get(':id/messages')
  @Requires({ permissions: ['ops:read'] })
  @ApiOperation({
    operationId: 'listInboxMessages',
    summary: 'Conversation message stream ordered by conversation_seq',
  })
  @ApiOkResponse({ description: 'Message page oldest-first.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - bad cursor.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:read.' })
  @ApiNotFoundResponse({ description: 'CONVERSATION_NOT_FOUND.' })
  @ApiQuery({
    name: 'afterSeq',
    required: false,
    description: 'Conversation seq cursor',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1-100, default 50',
  })
  async messages(
    @Param('id') id: string,
    @Query('afterSeq') afterSeq?: string,
    @Query('limit') limit?: string,
  ): Promise<{
    data: InboxMessagePageDto['data'];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const conversationId = this.parseId(id);
    const pageLimit = toLimit(limit, 50);
    const seq = this.parseSeq(afterSeq);
    const result = await this.inbox.listMessages(
      conversationId,
      seq,
      pageLimit,
    );
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['ops:inbox'] })
  @Audited('ops.inbox.message', 'conversation')
  @ApiOperation({
    operationId: 'sendInboxMessage',
    summary: 'Send a staff reply to the visitor and mirror to the provider',
  })
  @ApiOkResponse({ description: 'Staff message persisted and broadcast.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - empty text.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:inbox.' })
  @ApiNotFoundResponse({ description: 'CONVERSATION_NOT_FOUND.' })
  @ApiConflictResponse({
    description: 'HANDOFF_NOT_OPEN or CHAT_SESSION_EXPIRED.',
  })
  async send(
    @Param('id') id: string,
    @Body() body: SendInboxMessageDto,
    @CurrentUser() user: AuthUser,
  ): Promise<InboxMessageDto> {
    const result = await this.sendStaffMessage.execute({
      conversationId: this.parseId(id),
      bodyText: body.bodyText,
      actorUserId: user.id,
      actorName: user.email,
      mirrorToProvider: true,
    });
    return result.message;
  }

  @Post(':id/claim')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['ops:inbox'] })
  @Audited('ops.inbox.claim', 'conversation')
  @ApiOperation({
    operationId: 'claimInboxConversation',
    summary: 'Claim the open handoff (first claim wins)',
  })
  @ApiOkResponse({ description: 'Claimed; conversation is human-active.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:inbox.' })
  @ApiNotFoundResponse({
    description: 'CONVERSATION_NOT_FOUND or HANDOFF_NOT_FOUND.',
  })
  @ApiConflictResponse({ description: 'HANDOFF_ALREADY_CLAIMED.' })
  async claim(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<InboxConversationDto> {
    const result = await this.claimHandoff.execute({
      conversationId: this.parseId(id),
      actorUserId: user.id,
      actorName: user.email,
    });
    return result.conversation;
  }

  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['ops:inbox'] })
  @Audited('ops.inbox.release', 'conversation')
  @ApiOperation({
    operationId: 'releaseInboxConversation',
    summary: 'Release a claimed handoff back to the waiting queue',
  })
  @ApiOkResponse({ description: 'Released; conversation is waiting again.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:inbox.' })
  @ApiNotFoundResponse({
    description: 'CONVERSATION_NOT_FOUND or HANDOFF_NOT_FOUND.',
  })
  release(@Param('id') id: string): Promise<InboxConversationDto> {
    return this.releaseHandoff.execute(this.parseId(id));
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['ops:inbox'] })
  @Audited('ops.inbox.close', 'conversation')
  @ApiOperation({
    operationId: 'closeInboxConversation',
    summary: 'Resolve the handoff and close the chat session and conversation',
  })
  @ApiOkResponse({ description: 'Closed; the visitor is notified.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:inbox.' })
  @ApiNotFoundResponse({ description: 'CONVERSATION_NOT_FOUND.' })
  close(
    @Param('id') id: string,
    @Body() body: CloseInboxConversationDto,
  ): Promise<InboxConversationDto> {
    return this.closeHandoff.execute({
      conversationId: this.parseId(id),
      ...(body?.reason ? { reason: body.reason } : {}),
    });
  }

  @Post(':id/notes')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['ops:inbox'] })
  @Audited('ops.inbox.note', 'conversation')
  @ApiOperation({
    operationId: 'addInboxNote',
    summary: 'Add an internal note (never bridged to the visitor)',
  })
  @ApiOkResponse({ description: 'Note stored with visibility=internal.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - empty text.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:inbox.' })
  @ApiNotFoundResponse({ description: 'CONVERSATION_NOT_FOUND.' })
  note(
    @Param('id') id: string,
    @Body() body: AddInboxNoteDto,
    @CurrentUser() user: AuthUser,
  ): Promise<InboxMessageDto> {
    return this.addNote.execute({
      conversationId: this.parseId(id),
      bodyText: body.bodyText,
      actorUserId: user.id,
    });
  }

  private parseId(raw: string): string {
    const uuid = PrefixedId.tryAnyToUuid(raw);
    if (!uuid) throw invalid('id');
    return uuid;
  }

  private parseSeq(raw?: string): number {
    if (!raw) return 0;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0) throw invalid('afterSeq');
    return value;
  }

  private parseDate(raw: string): Date {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) throw invalid('date');
    return date;
  }
}

function invalid(field: string): BadRequestException {
  return new BadRequestException({
    code: 'VALIDATION_FAILED',
    message: `Invalid ${field}.`,
  });
}
