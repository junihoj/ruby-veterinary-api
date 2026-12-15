import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { HttpException, HttpStatus } from '@nestjs/common';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { TokenVersionStore } from '../../../../shared/auth/token-version.store';
import { UserRepository } from '../../infrastructure/repositories/user.repository';
import { SessionRepository } from '../../infrastructure/repositories/session.repository';
import {
  EmailVerificationTokenRepository,
  PasswordResetTokenRepository,
} from '../../infrastructure/repositories/account-token.repository';
import { AccountTokenService } from '../../infrastructure/services/account-token.service';
import { Argon2Hasher } from '../../infrastructure/services/argon2-hasher';
import {
  ClientEmailVerified,
  EmailVerificationRequested,
  PasswordChanged,
  PasswordResetRequested,
} from '../events/account.events';

export class ForgotPasswordCommand {
  constructor(public readonly email: string) {}
}

export class ResetPasswordCommand {
  constructor(
    public readonly token: string,
    public readonly newPassword: string,
  ) {}
}

export class VerifyEmailCommand {
  constructor(public readonly token: string) {}
}

export class ResendEmailVerificationCommand {
  constructor(public readonly userId: string) {}
}

@CommandHandler(ForgotPasswordCommand)
export class ForgotPasswordHandler implements ICommandHandler<ForgotPasswordCommand> {
  constructor(
    private readonly users: UserRepository,
    private readonly resetTokens: PasswordResetTokenRepository,
    private readonly tokens: AccountTokenService,
    private readonly uow: UnitOfWork,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(command: ForgotPasswordCommand): Promise<void> {
    const email = command.email.trim().toLowerCase();
    const user = await this.users.findByEmail(email);
    if (!user || user.status !== 'active' || !user.passwordHash) return;

    const issued = this.tokens.issue(user.id, 'password_reset');
    await this.uow.run(async (tx) => {
      await this.resetTokens.invalidateActiveForUser(user.id, tx);
      await this.resetTokens.create(
        {
          userId: user.id,
          tokenHash: issued.tokenHash,
          jti: issued.jti,
          expiresAt: issued.expiresAt,
        },
        tx,
      );
      await this.events.publish(
        new PasswordResetRequested(
          {
            userId: PrefixedId.format('user', user.id),
            resetUrl: issued.url,
            expiresAt: issued.expiresAt.toISOString(),
          },
          { aggregateType: 'User', aggregateId: user.id },
        ),
        tx,
      );
    });
  }
}

@CommandHandler(ResetPasswordCommand)
export class ResetPasswordHandler implements ICommandHandler<ResetPasswordCommand> {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly resetTokens: PasswordResetTokenRepository,
    private readonly tokens: AccountTokenService,
    private readonly hasher: Argon2Hasher,
    private readonly uow: UnitOfWork,
    private readonly events: IntegrationEventPublisher,
    private readonly tokenVersions: TokenVersionStore,
  ) {}

  async execute(command: ResetPasswordCommand): Promise<void> {
    const payload = this.tokens.verify(command.token, 'password_reset');
    if (!payload) throw invalidToken();
    const tokenHash = this.tokens.hash(command.token);
    const passwordHash = await this.hasher.hash(command.newPassword);

    let userId: string | null = null;
    let newVersion = 0;
    await this.uow.run(async (tx) => {
      const token = await this.resetTokens.findByTokenHash(tokenHash, tx);
      const now = new Date();
      if (
        !token ||
        token.userId !== payload.sub ||
        token.jti !== payload.jti ||
        token.usedAt !== null ||
        token.expiresAt <= now
      ) {
        throw invalidToken();
      }
      const user = await this.users.findById(token.userId, tx);
      if (!user || user.status !== 'active') throw invalidToken();
      if (!(await this.resetTokens.consume(token.id, now, tx))) {
        throw invalidToken();
      }
      const updated = await this.users.updatePassword(
        token.userId,
        passwordHash,
        tx,
      );
      await this.sessions.revokeAllForUser(token.userId, tx);
      await this.events.publish(
        new PasswordChanged(
          { userId: PrefixedId.format('user', token.userId) },
          { aggregateType: 'User', aggregateId: token.userId },
        ),
        tx,
      );
      userId = token.userId;
      newVersion = updated.tokenVersion;
    });

    if (userId) {
      this.tokenVersions.invalidate(userId, newVersion);
    }
  }
}

@CommandHandler(VerifyEmailCommand)
export class VerifyEmailHandler implements ICommandHandler<VerifyEmailCommand> {
  constructor(
    private readonly users: UserRepository,
    private readonly verificationTokens: EmailVerificationTokenRepository,
    private readonly tokens: AccountTokenService,
    private readonly uow: UnitOfWork,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(command: VerifyEmailCommand): Promise<{ status: 'verified' }> {
    const payload = this.tokens.verify(command.token, 'email_verify');
    if (!payload) throw invalidToken();
    const tokenHash = this.tokens.hash(command.token);

    await this.uow.run(async (tx) => {
      const token = await this.verificationTokens.findByTokenHash(
        tokenHash,
        tx,
      );
      const now = new Date();
      if (
        !token ||
        token.userId !== payload.sub ||
        token.jti !== payload.jti ||
        token.usedAt !== null ||
        token.expiresAt <= now
      ) {
        throw invalidToken();
      }
      const user = await this.users.findById(token.userId, tx);
      if (!user || user.status !== 'active') throw invalidToken();
      if (!(await this.verificationTokens.consume(token.id, now, tx))) {
        throw invalidToken();
      }
      await this.users.markEmailVerified(token.userId, tx, now);
      await this.events.publish(
        new ClientEmailVerified(
          { userId: PrefixedId.format('user', token.userId) },
          { aggregateType: 'User', aggregateId: token.userId },
        ),
        tx,
      );
    });
    return { status: 'verified' };
  }
}

@CommandHandler(ResendEmailVerificationCommand)
export class ResendEmailVerificationHandler implements ICommandHandler<ResendEmailVerificationCommand> {
  constructor(
    private readonly users: UserRepository,
    private readonly verificationTokens: EmailVerificationTokenRepository,
    private readonly tokens: AccountTokenService,
    private readonly uow: UnitOfWork,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(command: ResendEmailVerificationCommand): Promise<void> {
    const user = await this.users.findById(command.userId);
    if (
      !user ||
      user.kind === 'staff' ||
      user.status !== 'active' ||
      user.emailVerifiedAt !== null
    ) {
      return;
    }
    const issued = this.tokens.issue(user.id, 'email_verify');
    await this.uow.run(async (tx) => {
      await this.verificationTokens.invalidateActiveForUser(user.id, tx);
      await this.verificationTokens.create(
        {
          userId: user.id,
          tokenHash: issued.tokenHash,
          jti: issued.jti,
          expiresAt: issued.expiresAt,
        },
        tx,
      );
      await this.events.publish(
        new EmailVerificationRequested(
          {
            userId: PrefixedId.format('user', user.id),
            verificationUrl: issued.url,
            expiresAt: issued.expiresAt.toISOString(),
          },
          { aggregateType: 'User', aggregateId: user.id },
        ),
        tx,
      );
    });
  }
}

function invalidToken(): HttpException {
  return new HttpException(
    {
      code: 'INVALID_TOKEN',
      message: 'This link is invalid or has expired.',
    },
    HttpStatus.BAD_REQUEST,
  );
}
