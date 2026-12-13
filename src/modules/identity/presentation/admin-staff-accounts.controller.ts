import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Public,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import {
  AcceptStaffInvitationCommand,
  CreateStaffAccountCommand,
  DeactivateStaffAccountCommand,
  GetStaffAccountQuery,
  ListStaffAccountsQuery,
  ReactivateStaffAccountCommand,
  ResendStaffInvitationCommand,
  UpdateStaffAccountCommand,
  UpdateStaffRolesCommand,
} from '../application/commands/staff-account.commands';
import { IdentityFacadePort } from '../application/facades/identity-facade-port';
import {
  AcceptStaffInvitationDto,
  CreateStaffAccountDto,
  DeactivateStaffAccountDto,
  StaffAccountDto,
  StaffInvitationIssuedDto,
  UpdateStaffAccountDto,
  UpdateStaffRolesDto,
} from '../application/dto/staff-account.dto';
import { AuthTokensDto } from '../application/dto/auth-response.dto';

@Controller('admin/staff-accounts')
@ApiTags('Auth')
@ApiBearerAuth()
@Requires({ permissions: ['staff:admin'] })
export class AdminStaffAccountsController {
  constructor(private readonly identity: IdentityFacadePort) {}

  @Get()
  @ApiOperation({
    operationId: 'listStaffAccounts',
    summary: 'Staff accounts with roles and status',
  })
  async list(
    @Query('status') status?: string,
    @Query('role') role?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: StaffAccountDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.identity.listStaffAccounts(
      new ListStaffAccountsQuery(
        {
          ...(status ? { status } : {}),
          ...(role ? { role } : {}),
          ...(q ? { q } : {}),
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

  @Get(':id')
  @ApiOperation({
    operationId: 'getStaffAccount',
    summary: 'Staff account detail',
  })
  get(@Param('id') id: string): Promise<StaffAccountDto> {
    return this.identity.getStaffAccount(new GetStaffAccountQuery(id));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Audited('identity.staff-account.create', 'User')
  @ApiOperation({
    operationId: 'createStaffAccount',
    summary: 'Invite a staff account',
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateStaffAccountDto,
  ): Promise<StaffInvitationIssuedDto> {
    return this.identity.createStaffAccount(
      new CreateStaffAccountCommand(body, user.id),
    );
  }

  @Patch(':id')
  @Audited('identity.staff-account.update', 'User')
  @ApiOperation({
    operationId: 'updateStaffAccount',
    summary: 'Update display name, phone, or profile link',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateStaffAccountDto,
  ): Promise<StaffAccountDto> {
    return this.identity.updateStaffAccount(
      new UpdateStaffAccountCommand(id, body, user.id),
    );
  }

  @Patch(':id/roles')
  @Audited('identity.staff-account.roles', 'User')
  @ApiOperation({
    operationId: 'updateStaffAccountRoles',
    summary: 'Grant or revoke staff roles',
  })
  roles(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateStaffRolesDto,
  ): Promise<StaffAccountDto> {
    return this.identity.updateStaffRoles(
      new UpdateStaffRolesCommand(id, body, user.id),
    );
  }

  @Post(':id/resend-invitation')
  @HttpCode(HttpStatus.CREATED)
  @Audited('identity.staff-account.resend-invitation', 'User')
  @ApiOperation({
    operationId: 'resendStaffInvitation',
    summary: 'Revoke the old invitation and send a new one',
  })
  resend(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<StaffInvitationIssuedDto> {
    return this.identity.resendStaffInvitation(
      new ResendStaffInvitationCommand(id, user.id),
    );
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @Audited('identity.staff-account.deactivate', 'User')
  @ApiOperation({
    operationId: 'deactivateStaffAccount',
    summary: 'Suspend the account and revoke its tokens',
  })
  deactivate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: DeactivateStaffAccountDto,
  ): Promise<StaffAccountDto> {
    return this.identity.deactivateStaffAccount(
      new DeactivateStaffAccountCommand(id, body?.reason ?? null, user.id),
    );
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @Audited('identity.staff-account.reactivate', 'User')
  @ApiOperation({
    operationId: 'reactivateStaffAccount',
    summary: 'Reactivate a suspended account',
  })
  reactivate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<StaffAccountDto> {
    return this.identity.reactivateStaffAccount(
      new ReactivateStaffAccountCommand(id, user.id),
    );
  }
}

@Controller('auth/staff')
@ApiTags('Auth')
export class StaffAuthController {
  constructor(private readonly identity: IdentityFacadePort) {}

  @Public()
  @Post('accept-invitation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'acceptStaffInvitation',
    summary: 'Set a password and activate an invited staff account',
  })
  accept(@Body() body: AcceptStaffInvitationDto): Promise<AuthTokensDto> {
    return this.identity.acceptStaffInvitation(
      new AcceptStaffInvitationCommand(body),
    );
  }
}
