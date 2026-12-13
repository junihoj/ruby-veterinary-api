import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { IdentityFacade } from './application/facades/identity-facade';
import { IdentityFacadePort } from './application/facades/identity-facade-port';
import { UserRepository } from './infrastructure/repositories/user.repository';
import { SessionRepository } from './infrastructure/repositories/session.repository';
import { StaffAccountRepository } from './infrastructure/repositories/staff-account.repository';
import { StaffInvitationRepository } from './infrastructure/repositories/staff-invitation.repository';
import { Argon2Hasher } from './infrastructure/services/argon2-hasher';
import { TokenService } from './infrastructure/services/token.service';
import { RefreshTokenService } from './infrastructure/services/refresh-token.service';
import { StaffInvitationService } from './infrastructure/services/staff-invitation.service';
import { RegisterUserHandler } from './application/handlers/register-user.handler';
import { LoginUserHandler } from './application/handlers/login-user.handler';
import { RefreshTokensHandler } from './application/handlers/refresh-tokens.handler';
import { LogoutUserHandler } from './application/handlers/logout-user.handler';
import { GetCurrentUserHandler } from './application/handlers/get-current-user.handler';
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
import { StaffBootstrapService } from './application/services/staff-bootstrap.service';
import { AuthController } from './presentation/auth.controller';
import {
  AdminStaffAccountsController,
  StaffAuthController,
} from './presentation/admin-staff-accounts.controller';

/**
 * Identity bounded context (schema: identity) — M2: auth operations
 * (register/login/refresh/logout/me) with rotating refresh tokens (ADR-0011).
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
    Argon2Hasher,
    TokenService,
    RefreshTokenService,
    StaffInvitationService,
    StaffBootstrapService,
    RegisterUserHandler,
    LoginUserHandler,
    RefreshTokensHandler,
    LogoutUserHandler,
    GetCurrentUserHandler,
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
  exports: [IdentityFacadePort, StaffBootstrapService],
})
export class IdentityModule {}
