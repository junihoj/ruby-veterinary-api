import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { IdentityFacade } from './application/facades/identity-facade';
import { IdentityFacadePort } from './application/facades/identity-facade-port';
import { UserRepository } from './infrastructure/repositories/user.repository';
import { SessionRepository } from './infrastructure/repositories/session.repository';
import { StaffAccountRepository } from './infrastructure/repositories/staff-account.repository';
import { StaffInvitationRepository } from './infrastructure/repositories/staff-invitation.repository';
import {
  EmailVerificationTokenRepository,
  PasswordResetTokenRepository,
} from './infrastructure/repositories/account-token.repository';
import { DataExportRequestRepository } from './infrastructure/repositories/data-export.repository';
import { DeletionRequestRepository } from './infrastructure/repositories/deletion-request.repository';
import { Argon2Hasher } from './infrastructure/services/argon2-hasher';
import { TokenService } from './infrastructure/services/token.service';
import { RefreshTokenService } from './infrastructure/services/refresh-token.service';
import { StaffInvitationService } from './infrastructure/services/staff-invitation.service';
import { AccountTokenService } from './infrastructure/services/account-token.service';
import { RegisterUserHandler } from './application/handlers/register-user.handler';
import { LoginUserHandler } from './application/handlers/login-user.handler';
import { RefreshTokensHandler } from './application/handlers/refresh-tokens.handler';
import { LogoutUserHandler } from './application/handlers/logout-user.handler';
import { GetCurrentUserHandler } from './application/handlers/get-current-user.handler';
import {
  ForgotPasswordHandler,
  ResendEmailVerificationHandler,
  ResetPasswordHandler,
  VerifyEmailHandler,
} from './application/handlers/account.handlers';
import {
  RequestAccountDeletionHandler,
  RequestDataExportHandler,
} from './application/handlers/account-lifecycle.handlers';
import {
  AcceptStaffInvitationHandler,
  CreateStaffAccountHandler,
  DeactivateStaffAccountHandler,
  GetStaffAccountHandler,
  ListStaffAccountsHandler,
  ReactivateStaffAccountHandler,
  ResendStaffInvitationHandler,
  UpdateStaffAccountHandler,
  UpdateStaffRolesHandler,
} from './application/handlers/staff-account.handlers';
import { DataExportJob } from './application/jobs/data-export.job';
import { IdentitySessionRetentionJob } from './application/jobs/identity-session-retention.job';
import { IdentityAuthTokenRetentionJob } from './application/jobs/identity-auth-token-retention.job';
import { IdentityExportCleanupJob } from './application/jobs/identity-export-cleanup.job';
import { StaffBootstrapService } from './application/services/staff-bootstrap.service';
import { AuthController } from './presentation/auth.controller';
import {
  AdminStaffAccountsController,
  StaffAuthController,
} from './presentation/admin-staff-accounts.controller';

/**
 * Identity bounded context (schema: identity) - M2: auth operations
 * (register/login/refresh/logout/me) with rotating refresh tokens (ADR-0011),
 * extended in M14 with password reset, email verification, data export, and
 * account deletion requests.
 */
@Module({
  imports: [CqrsModule],
  controllers: [
    AuthController,
    AdminStaffAccountsController,
    StaffAuthController,
  ],
  providers: [
    IdentityFacade,
    { provide: IdentityFacadePort, useExisting: IdentityFacade },
    UserRepository,
    SessionRepository,
    StaffAccountRepository,
    StaffInvitationRepository,
    PasswordResetTokenRepository,
    EmailVerificationTokenRepository,
    DataExportRequestRepository,
    DeletionRequestRepository,
    Argon2Hasher,
    TokenService,
    RefreshTokenService,
    StaffInvitationService,
    AccountTokenService,
    StaffBootstrapService,
    RegisterUserHandler,
    LoginUserHandler,
    RefreshTokensHandler,
    LogoutUserHandler,
    GetCurrentUserHandler,
    ForgotPasswordHandler,
    ResetPasswordHandler,
    VerifyEmailHandler,
    ResendEmailVerificationHandler,
    RequestDataExportHandler,
    RequestAccountDeletionHandler,
    DataExportJob,
    IdentitySessionRetentionJob,
    IdentityAuthTokenRetentionJob,
    IdentityExportCleanupJob,
    ListStaffAccountsHandler,
    GetStaffAccountHandler,
    CreateStaffAccountHandler,
    UpdateStaffAccountHandler,
    UpdateStaffRolesHandler,
    DeactivateStaffAccountHandler,
    ReactivateStaffAccountHandler,
    ResendStaffInvitationHandler,
    AcceptStaffInvitationHandler,
  ],
  exports: [
    IdentityFacadePort,
    StaffBootstrapService,
    DataExportRequestRepository,
    DataExportJob,
    IdentitySessionRetentionJob,
    IdentityAuthTokenRetentionJob,
    IdentityExportCleanupJob,
  ],
})
export class IdentityModule {}
