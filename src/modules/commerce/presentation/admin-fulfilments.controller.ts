import {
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
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import { TransitionFulfilmentCommand } from '../application/commands/transition-fulfilment.command';
import { FulfilmentTransitionDto } from '../application/dto/commerce.requests.dto';
import {
  FulfilmentQueueItemDto,
  FulfilmentTransitionDto as FulfilmentTransitionResponseDto,
} from '../application/dto/commerce.responses.dto';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import { ListFulfilmentsQuery } from '../application/queries/list-fulfilments.query';

/**
 * Physical fulfilment staff API (M11, commerce.yaml admin fulfilments).
 * `orders:read` lists the queue; `orders:write` advances the state machine
 * (each write is audited automatically).
 */
@Controller('admin/fulfilments')
@ApiTags('Orders')
@ApiBearerAuth()
@Requires({ permissions: ['orders:read'] })
export class AdminFulfilmentsController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminFulfilments',
    summary: 'Fulfilment queue with composite pick lists',
  })
  @ApiOkResponse({
    description: 'Fulfilments (cursor-paginated, oldest first).',
  })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({
    name: 'method',
    required: false,
    enum: ['ship', 'pickup', 'digital'],
  })
  @ApiQuery({ name: 'orderStatus', required: false })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1–100, default 20',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'ful_… cursor' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing orders:read.' })
  async list(
    @Query('status') status?: string,
    @Query('method') method?: string,
    @Query('orderStatus') orderStatus?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: FulfilmentQueueItemDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.commerce.listAdminFulfilments(
      new ListFulfilmentsQuery(
        {
          ...(status ? { status } : {}),
          ...(method ? { method } : {}),
          ...(orderStatus ? { orderStatus } : {}),
        },
        pageLimit,
        cursor,
      ),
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

  @Post(':id/transitions')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['orders:write'] })
  @Audited('fulfilment.transition', 'Fulfilment')
  @ApiOperation({
    operationId: 'transitionAdminFulfilment',
    summary: 'Advance a fulfilment through its method-specific state machine',
  })
  @ApiOkResponse({
    description: 'The updated fulfilment plus the previous status.',
  })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing orders:write.' })
  @ApiNotFoundResponse({
    description: 'RESOURCE_NOT_FOUND — unknown fulfilment.',
  })
  @ApiConflictResponse({
    description:
      'INVALID_FULFILMENT_TRANSITION — illegal target for this state.',
  })
  transition(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: FulfilmentTransitionDto,
  ): Promise<FulfilmentTransitionResponseDto> {
    return this.commerce.transitionAdminFulfilment(
      new TransitionFulfilmentCommand(id, body, user.id),
    );
  }
}
