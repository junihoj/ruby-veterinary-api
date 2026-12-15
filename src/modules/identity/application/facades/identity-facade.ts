import { Injectable } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { IdentityFacadePort } from './identity-facade-port';
import { AuthTokensDto, AuthUserDto } from '../dto/auth-response.dto';
import { LoginUserCommand } from '../commands/login-user.command';
import { LogoutUserCommand } from '../commands/logout-user.command';
import { RefreshTokensCommand } from '../commands/refresh-tokens.command';
import { RegisterUserCommand } from '../commands/register-user.command';
import { GetCurrentUserQuery } from '../queries/get-current-user.query';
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
} from '../commands/staff-account.commands';
import {
  ForgotPasswordCommand,
  ResendEmailVerificationCommand,
  ResetPasswordCommand,
  VerifyEmailCommand,
} from '../handlers/account.handlers';
import {
  RequestAccountDeletionCommand,
  RequestDataExportCommand,
} from '../handlers/account-lifecycle.handlers';
import type { IdentityExportData } from './identity-facade-port';
import type {
  StaffAccountDto,
  StaffInvitationIssuedDto,
} from '../dto/staff-account.dto';
import { UserRepository } from '../../infrastructure/repositories/user.repository';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { toAuthUserDto } from '../dto/user.mapper';

/**
 * Identity facade (§3): thin delegation to the CQRS buses. Handlers own the
 * behaviour; cross-context consumers see only this port.
 */
@Injectable()
export class IdentityFacade implements IdentityFacadePort {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
    private readonly users: UserRepository,
  ) {}

  register(command: RegisterUserCommand): Promise<AuthUserDto> {
    return this.commands.execute(command);
  }

  login(command: LoginUserCommand): Promise<AuthTokensDto> {
    return this.commands.execute(command);
  }

  refresh(command: RefreshTokensCommand): Promise<AuthTokensDto> {
    return this.commands.execute(command);
  }

  logout(command: LogoutUserCommand): Promise<void> {
    return this.commands.execute(command);
  }

  getCurrentUser(query: GetCurrentUserQuery): Promise<AuthUserDto> {
    return this.queries.execute(query);
  }

  listStaffAccounts(query: ListStaffAccountsQuery): Promise<{
    data: StaffAccountDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    return this.queries.execute(query);
  }

  getStaffAccount(query: GetStaffAccountQuery): Promise<StaffAccountDto> {
    return this.queries.execute(query);
  }

  createStaffAccount(
    command: CreateStaffAccountCommand,
  ): Promise<StaffInvitationIssuedDto> {
    return this.commands.execute(command);
  }

  updateStaffAccount(
    command: UpdateStaffAccountCommand,
  ): Promise<StaffAccountDto> {
    return this.commands.execute(command);
  }

  updateStaffRoles(command: UpdateStaffRolesCommand): Promise<StaffAccountDto> {
    return this.commands.execute(command);
  }

  deactivateStaffAccount(
    command: DeactivateStaffAccountCommand,
  ): Promise<StaffAccountDto> {
    return this.commands.execute(command);
  }

  reactivateStaffAccount(
    command: ReactivateStaffAccountCommand,
  ): Promise<StaffAccountDto> {
    return this.commands.execute(command);
  }

  resendStaffInvitation(
    command: ResendStaffInvitationCommand,
  ): Promise<StaffInvitationIssuedDto> {
    return this.commands.execute(command);
  }

  acceptStaffInvitation(
    command: AcceptStaffInvitationCommand,
  ): Promise<AuthTokensDto> {
    return this.commands.execute(command);
  }

  forgotPassword(command: ForgotPasswordCommand): Promise<void> {
    return this.commands.execute(command);
  }

  resetPassword(command: ResetPasswordCommand): Promise<void> {
    return this.commands.execute(command);
  }

  verifyEmail(command: VerifyEmailCommand): Promise<{ status: 'verified' }> {
    return this.commands.execute(command);
  }

  resendEmailVerification(
    command: ResendEmailVerificationCommand,
  ): Promise<void> {
    return this.commands.execute(command);
  }

  requestDataExport(
    command: RequestDataExportCommand,
  ): Promise<{ status: 'queued' }> {
    return this.commands.execute(command);
  }

  requestAccountDeletion(
    command: RequestAccountDeletionCommand,
  ): Promise<{ status: 'requested' }> {
    return this.commands.execute(command);
  }

  async exportIdentityData(userId: string): Promise<IdentityExportData | null> {
    const user = await this.users.findById(userId);
    if (!user) return null;
    return {
      id: PrefixedId.format('user', user.id),
      email: user.email,
      displayName: user.displayName,
      phone: user.phone,
      kind: user.kind,
      status: user.status,
      roles: user.roles,
      emailVerified: user.emailVerifiedAt !== null,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    };
  }

  async getUserById(userId: string): Promise<AuthUserDto | null> {
    const user = await this.users.findById(userId);
    return user ? toAuthUserDto(user) : null;
  }

  async resolveRoles(userId: string): Promise<string[]> {
    const user = await this.users.findById(userId);
    return user ? user.roles : [];
  }
}
