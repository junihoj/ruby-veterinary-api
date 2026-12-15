import { AuthTokensDto, AuthUserDto } from '../dto/auth-response.dto';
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
import { LoginUserCommand } from '../commands/login-user.command';
import { LogoutUserCommand } from '../commands/logout-user.command';
import { RefreshTokensCommand } from '../commands/refresh-tokens.command';
import { RegisterUserCommand } from '../commands/register-user.command';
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
import type {
  StaffAccountDto,
  StaffInvitationIssuedDto,
} from '../dto/staff-account.dto';
import { GetCurrentUserQuery } from '../queries/get-current-user.query';

/**
 * Public API of the Identity context (§6.1). Other modules depend only on this
 * abstract port, bound to the concrete facade with `useExisting` (§3).
 *
 * M2: auth operations (register/login/refresh/logout/me) plus the read
 * methods cross-context consumers need (getUserById, resolveRoles).
 */
export abstract class IdentityFacadePort {
  abstract register(command: RegisterUserCommand): Promise<AuthUserDto>;
  abstract login(command: LoginUserCommand): Promise<AuthTokensDto>;
  abstract refresh(command: RefreshTokensCommand): Promise<AuthTokensDto>;
  abstract logout(command: LogoutUserCommand): Promise<void>;
  abstract getCurrentUser(query: GetCurrentUserQuery): Promise<AuthUserDto>;

  /** M13 staff administration. */
  abstract listStaffAccounts(query: ListStaffAccountsQuery): Promise<{
    data: StaffAccountDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }>;
  abstract getStaffAccount(
    query: GetStaffAccountQuery,
  ): Promise<StaffAccountDto>;
  abstract createStaffAccount(
    command: CreateStaffAccountCommand,
  ): Promise<StaffInvitationIssuedDto>;
  abstract updateStaffAccount(
    command: UpdateStaffAccountCommand,
  ): Promise<StaffAccountDto>;
  abstract updateStaffRoles(
    command: UpdateStaffRolesCommand,
  ): Promise<StaffAccountDto>;
  abstract deactivateStaffAccount(
    command: DeactivateStaffAccountCommand,
  ): Promise<StaffAccountDto>;
  abstract reactivateStaffAccount(
    command: ReactivateStaffAccountCommand,
  ): Promise<StaffAccountDto>;
  abstract resendStaffInvitation(
    command: ResendStaffInvitationCommand,
  ): Promise<StaffInvitationIssuedDto>;
  abstract acceptStaffInvitation(
    command: AcceptStaffInvitationCommand,
  ): Promise<AuthTokensDto>;

  /** M14 account lifecycle: password reset and email verification. */
  abstract forgotPassword(command: ForgotPasswordCommand): Promise<void>;
  abstract resetPassword(command: ResetPasswordCommand): Promise<void>;
  abstract verifyEmail(
    command: VerifyEmailCommand,
  ): Promise<{ status: 'verified' }>;
  abstract resendEmailVerification(
    command: ResendEmailVerificationCommand,
  ): Promise<void>;
  abstract requestDataExport(
    command: RequestDataExportCommand,
  ): Promise<{ status: 'queued' }>;
  abstract requestAccountDeletion(
    command: RequestAccountDeletionCommand,
  ): Promise<{ status: 'requested' }>;

  /** M14 data export: safe identity profile snapshot (no secrets). */
  abstract exportIdentityData(
    userId: string,
  ): Promise<IdentityExportData | null>;

  /** Cross-context reads (care-coordination, care-messaging, operations). */
  abstract getUserById(userId: string): Promise<AuthUserDto | null>;
  abstract resolveRoles(userId: string): Promise<string[]>;
}

export interface IdentityExportData {
  id: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  kind: 'client' | 'staff';
  status: string;
  roles: string[];
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}
