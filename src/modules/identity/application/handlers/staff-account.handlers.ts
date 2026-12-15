import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { HttpException, HttpStatus } from '@nestjs/common';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { TokenVersionStore } from '../../../../shared/auth/token-version.store';
import { Argon2Hasher } from '../../infrastructure/services/argon2-hasher';
import { StaffInvitationService } from '../../infrastructure/services/staff-invitation.service';
import { StaffAccountRepository } from '../../infrastructure/repositories/staff-account.repository';
import { StaffInvitationRepository } from '../../infrastructure/repositories/staff-invitation.repository';
import { SessionRepository } from '../../infrastructure/repositories/session.repository';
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
  StaffAccountDto,
  StaffInvitationIssuedDto,
} from '../dto/staff-account.dto';
import {
  StaffDeactivated,
  StaffInvitationAccepted,
  StaffInvited,
  StaffReactivated,
  StaffRoleGranted,
  StaffRoleRevoked,
} from '../events/staff.events';
import { LoginUserHandler } from './login-user.handler';
import { AuthTokensDto } from '../dto/auth-response.dto';

@QueryHandler(ListStaffAccountsQuery)
export class ListStaffAccountsHandler implements IQueryHandler<ListStaffAccountsQuery> {
  constructor(private readonly staff: StaffAccountRepository) {}

  async execute(query: ListStaffAccountsQuery): Promise<{
    data: StaffAccountDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const cursor = query.cursor
      ? (PrefixedId.tryAnyToUuid(query.cursor) ?? undefined)
      : undefined;
    const rows = await this.staff.list(query.filters, query.limit, cursor);
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      data: page.map(toStaffDto),
      nextCursor: hasMore
        ? PrefixedId.format('user', page[page.length - 1].id)
        : null,
      hasMore,
    };
  }
}

@QueryHandler(GetStaffAccountQuery)
export class GetStaffAccountHandler implements IQueryHandler<GetStaffAccountQuery> {
  constructor(private readonly staff: StaffAccountRepository) {}

  async execute(query: GetStaffAccountQuery): Promise<StaffAccountDto> {
    const id = PrefixedId.tryAnyToUuid(query.userId);
    const row = id ? await this.staff.findById(id) : null;
    if (!row) throw notFound();
    return toStaffDto(row);
  }
}

@CommandHandler(CreateStaffAccountCommand)
export class CreateStaffAccountHandler implements ICommandHandler<CreateStaffAccountCommand> {
  constructor(
    private readonly staff: StaffAccountRepository,
    private readonly invitations: StaffInvitationRepository,
    private readonly invitationTokens: StaffInvitationService,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(
    command: CreateStaffAccountCommand,
  ): Promise<StaffInvitationIssuedDto> {
    if (command.input.roles.length === 0) {
      throw badRequest('Choose at least one staff role.');
    }
    if (await this.staff.findByEmail(command.input.email)) {
      throw new HttpException(
        { code: 'EMAIL_TAKEN', message: 'That email is already registered.' },
        HttpStatus.CONFLICT,
      );
    }
    const row = await this.staff.createInvited({
      email: command.input.email,
      displayName: command.input.displayName ?? null,
      phone: command.input.phone ?? null,
      roles: command.input.roles,
    });
    const invitation = this.invitationTokens.issue(row.id);
    await this.invitations.create({
      userId: row.id,
      tokenHash: invitation.tokenHash,
      jti: invitation.jti,
      expiresAt: invitation.expiresAt,
      createdBy: command.actorUserId,
    });
    await this.events.publish(
      new StaffInvited(
        {
          userId: PrefixedId.format('user', row.id),
          email: row.email,
          displayName: row.displayName,
          invitationUrl: invitation.url,
          expiresAt: invitation.expiresAt.toISOString(),
          invitedBy: PrefixedId.format('user', command.actorUserId),
        },
        { aggregateType: 'User', aggregateId: row.id },
      ),
    );
    return {
      userId: PrefixedId.format('user', row.id),
      email: row.email,
      expiresAt: invitation.expiresAt.toISOString(),
      invitationUrl: invitation.url,
    };
  }
}

@CommandHandler(UpdateStaffAccountCommand)
export class UpdateStaffAccountHandler implements ICommandHandler<UpdateStaffAccountCommand> {
  constructor(private readonly staff: StaffAccountRepository) {}

  async execute(command: UpdateStaffAccountCommand): Promise<StaffAccountDto> {
    const id = PrefixedId.tryAnyToUuid(command.userId);
    if (!id || !(await this.staff.findById(id))) throw notFound();
    const row = await this.staff.update(id, {
      ...(command.input.displayName !== undefined
        ? { displayName: command.input.displayName }
        : {}),
      ...(command.input.phone !== undefined
        ? { phone: command.input.phone }
        : {}),
    });
    return toStaffDto(row);
  }
}

@CommandHandler(UpdateStaffRolesCommand)
export class UpdateStaffRolesHandler implements ICommandHandler<UpdateStaffRolesCommand> {
  constructor(
    private readonly staff: StaffAccountRepository,
    private readonly events: IntegrationEventPublisher,
    private readonly tokenVersions: TokenVersionStore,
  ) {}

  async execute(command: UpdateStaffRolesCommand): Promise<StaffAccountDto> {
    const id = PrefixedId.tryAnyToUuid(command.userId);
    if (!id || !(await this.staff.findById(id))) throw notFound();
    if (id === command.actorUserId) {
      throw new HttpException(
        {
          code: 'SELF_ROLE_CHANGE_FORBIDDEN',
          message: 'You cannot change your own roles.',
        },
        HttpStatus.FORBIDDEN,
      );
    }

    const grant = command.input.grant ?? [];
    const revoke = command.input.revoke ?? [];
    if (revoke.includes('practice_manager')) {
      const managers = await this.staff.countActivePracticeManagers();
      const isManager = await this.staff.isActivePracticeManager(id);
      if (isManager && managers <= 1) {
        throw lastManager();
      }
    }

    const row = await this.staff.updateRoles(
      id,
      grant,
      revoke,
      command.actorUserId,
    );
    this.tokenVersions.invalidate(id, row.tokenVersion);
    for (const role of grant) {
      await this.events.publish(
        new StaffRoleGranted(
          {
            userId: PrefixedId.format('user', id),
            role,
            actorUserId: PrefixedId.format('user', command.actorUserId),
          },
          { aggregateType: 'User', aggregateId: id },
        ),
      );
    }
    for (const role of revoke) {
      await this.events.publish(
        new StaffRoleRevoked(
          {
            userId: PrefixedId.format('user', id),
            role,
            actorUserId: PrefixedId.format('user', command.actorUserId),
          },
          { aggregateType: 'User', aggregateId: id },
        ),
      );
    }
    return toStaffDto(row);
  }
}

@CommandHandler(DeactivateStaffAccountCommand)
export class DeactivateStaffAccountHandler implements ICommandHandler<DeactivateStaffAccountCommand> {
  constructor(
    private readonly staff: StaffAccountRepository,
    private readonly sessions: SessionRepository,
    private readonly events: IntegrationEventPublisher,
    private readonly tokenVersions: TokenVersionStore,
  ) {}

  async execute(
    command: DeactivateStaffAccountCommand,
  ): Promise<StaffAccountDto> {
    const id = PrefixedId.tryAnyToUuid(command.userId);
    if (!id || !(await this.staff.findById(id))) throw notFound();
    if (await this.staff.isActivePracticeManager(id)) {
      const managers = await this.staff.countActivePracticeManagers();
      if (managers <= 1) throw lastManager();
    }
    const row = await this.staff.setStatus(id, 'suspended');
    await this.sessions.revokeAllForUser(id);
    this.tokenVersions.invalidate(id, row.tokenVersion);
    await this.events.publish(
      new StaffDeactivated(
        {
          userId: PrefixedId.format('user', id),
          actorUserId: PrefixedId.format('user', command.actorUserId),
          reason: command.reason,
        },
        { aggregateType: 'User', aggregateId: id },
      ),
    );
    return toStaffDto(row);
  }
}

@CommandHandler(ReactivateStaffAccountCommand)
export class ReactivateStaffAccountHandler implements ICommandHandler<ReactivateStaffAccountCommand> {
  constructor(
    private readonly staff: StaffAccountRepository,
    private readonly events: IntegrationEventPublisher,
    private readonly tokenVersions: TokenVersionStore,
  ) {}

  async execute(
    command: ReactivateStaffAccountCommand,
  ): Promise<StaffAccountDto> {
    const id = PrefixedId.tryAnyToUuid(command.userId);
    if (!id || !(await this.staff.findById(id))) throw notFound();
    const row = await this.staff.setStatus(id, 'active');
    this.tokenVersions.invalidate(id, row.tokenVersion);
    await this.events.publish(
      new StaffReactivated(
        {
          userId: PrefixedId.format('user', id),
          actorUserId: PrefixedId.format('user', command.actorUserId),
        },
        { aggregateType: 'User', aggregateId: id },
      ),
    );
    return toStaffDto(row);
  }
}

@CommandHandler(ResendStaffInvitationCommand)
export class ResendStaffInvitationHandler implements ICommandHandler<ResendStaffInvitationCommand> {
  constructor(
    private readonly staff: StaffAccountRepository,
    private readonly invitations: StaffInvitationRepository,
    private readonly invitationTokens: StaffInvitationService,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(
    command: ResendStaffInvitationCommand,
  ): Promise<StaffInvitationIssuedDto> {
    const id = PrefixedId.tryAnyToUuid(command.userId);
    const row = id ? await this.staff.findById(id) : null;
    if (!row) throw notFound();
    if (row.status !== 'invited') {
      throw new HttpException(
        {
          code: 'INVALID_INVITATION',
          message: 'Only invited accounts can be re-invited.',
        },
        HttpStatus.CONFLICT,
      );
    }
    await this.invitations.revokeActiveForUser(id as string);
    const invitation = this.invitationTokens.issue(id as string);
    await this.invitations.create({
      userId: id as string,
      tokenHash: invitation.tokenHash,
      jti: invitation.jti,
      expiresAt: invitation.expiresAt,
      createdBy: command.actorUserId,
    });
    await this.events.publish(
      new StaffInvited(
        {
          userId: PrefixedId.format('user', id as string),
          email: row.email,
          displayName: row.displayName,
          invitationUrl: invitation.url,
          expiresAt: invitation.expiresAt.toISOString(),
          invitedBy: PrefixedId.format('user', command.actorUserId),
        },
        { aggregateType: 'User', aggregateId: id as string },
      ),
    );
    return {
      userId: PrefixedId.format('user', id as string),
      email: row.email,
      expiresAt: invitation.expiresAt.toISOString(),
      invitationUrl: invitation.url,
    };
  }
}

@CommandHandler(AcceptStaffInvitationCommand)
export class AcceptStaffInvitationHandler implements ICommandHandler<AcceptStaffInvitationCommand> {
  constructor(
    private readonly staff: StaffAccountRepository,
    private readonly invitations: StaffInvitationRepository,
    private readonly invitationTokens: StaffInvitationService,
    private readonly hasher: Argon2Hasher,
    private readonly sessions: SessionRepository,
    private readonly events: IntegrationEventPublisher,
    private readonly tokenVersions: TokenVersionStore,
    private readonly login: LoginUserHandler,
  ) {}

  async execute(command: AcceptStaffInvitationCommand): Promise<AuthTokensDto> {
    const payload = this.invitationTokens.verify(command.input.token);
    if (!payload) throw invalidInvitation();
    const invitation = await this.invitations.findByTokenHash(
      this.invitationTokens.hash(command.input.token),
    );
    if (
      !invitation ||
      invitation.userId !== payload.sub ||
      invitation.usedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date()
    ) {
      throw invalidInvitation();
    }
    const row = await this.staff.findById(payload.sub);
    if (!row || row.status !== 'invited') throw invalidInvitation();

    const passwordHash = await this.hasher.hash(command.input.password);
    const activated = await this.staff.setPasswordAndActivate(
      payload.sub,
      passwordHash,
    );
    await this.invitations.markUsed(invitation.id);
    await this.sessions.revokeAllForUser(payload.sub);
    this.tokenVersions.invalidate(payload.sub, activated.tokenVersion);
    await this.events.publish(
      new StaffInvitationAccepted(
        {
          userId: PrefixedId.format('user', payload.sub),
          invitationId: PrefixedId.format('staffInvitation', invitation.id),
        },
        { aggregateType: 'User', aggregateId: payload.sub },
      ),
    );
    return this.login.issueTokenPair(
      {
        id: activated.id,
        email: activated.email,
        displayName: activated.displayName,
        kind: 'staff',
        roles: activated.roles,
        emailVerifiedAt: activated.emailVerifiedAt,
        tokenVersion: activated.tokenVersion,
      },
      {},
    );
  }
}

function toStaffDto(row: {
  id: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  status: string;
  roles: string[];
  lastLoginAt: Date | null;
  createdAt: Date;
}): StaffAccountDto {
  return {
    id: PrefixedId.format('user', row.id),
    email: row.email,
    displayName: row.displayName,
    phone: row.phone,
    status: row.status,
    roles: row.roles,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    staffProfileId: null,
  };
}

function notFound(): HttpException {
  return new HttpException(
    { code: 'RESOURCE_NOT_FOUND', message: 'Staff account not found.' },
    HttpStatus.NOT_FOUND,
  );
}

function badRequest(message: string): HttpException {
  return new HttpException(
    { code: 'VALIDATION_FAILED', message },
    HttpStatus.BAD_REQUEST,
  );
}

function invalidInvitation(): HttpException {
  return new HttpException(
    {
      code: 'INVALID_INVITATION',
      message: 'This invitation is invalid, expired, or already used.',
    },
    HttpStatus.UNAUTHORIZED,
  );
}

function lastManager(): HttpException {
  return new HttpException(
    {
      code: 'LAST_PRACTICE_MANAGER',
      message: 'At least one active practice manager is required.',
    },
    HttpStatus.CONFLICT,
  );
}
