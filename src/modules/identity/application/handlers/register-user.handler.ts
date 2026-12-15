import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ConflictException } from '@nestjs/common';
import { RegisterUserCommand } from '../commands/register-user.command';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UserRepository } from '../../infrastructure/repositories/user.repository';
import { EmailVerificationTokenRepository } from '../../infrastructure/repositories/account-token.repository';
import { AccountTokenService } from '../../infrastructure/services/account-token.service';
import { Argon2Hasher } from '../../infrastructure/services/argon2-hasher';
import { toAuthUserDto } from '../dto/user.mapper';
import { AuthUserDto } from '../dto/auth-response.dto';
import {
  ClientRegistered,
  EmailVerificationRequested,
} from '../events/account.events';

@CommandHandler(RegisterUserCommand)
export class RegisterUserHandler implements ICommandHandler<RegisterUserCommand> {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: Argon2Hasher,
    private readonly verificationTokens: EmailVerificationTokenRepository,
    private readonly tokens: AccountTokenService,
    private readonly uow: UnitOfWork,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(command: RegisterUserCommand): Promise<AuthUserDto> {
    const email = command.email.trim().toLowerCase();
    const passwordHash = await this.hasher.hash(command.password);

    const user = await this.uow.run(async (tx) => {
      const existing = await this.users.findByEmail(email, tx);
      if (existing) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'An account with this email already exists.',
        });
      }

      const created = await this.users.create(
        {
          email,
          passwordHash,
          displayName: command.displayName,
          phone: command.phone,
        },
        tx,
      );

      // Re-issue with the real user id so the signed payload binds to the row.
      const verification = this.tokens.issue(created.id, 'email_verify');
      await this.verificationTokens.create(
        {
          userId: created.id,
          tokenHash: verification.tokenHash,
          jti: verification.jti,
          expiresAt: verification.expiresAt,
        },
        tx,
      );

      await this.events.publishAll(
        [
          new ClientRegistered(
            { userId: PrefixedId.format('user', created.id) },
            { aggregateType: 'User', aggregateId: created.id },
          ),
          new EmailVerificationRequested(
            {
              userId: PrefixedId.format('user', created.id),
              verificationUrl: verification.url,
              expiresAt: verification.expiresAt.toISOString(),
            },
            { aggregateType: 'User', aggregateId: created.id },
          ),
        ],
        tx,
      );

      return created;
    });

    return toAuthUserDto(user);
  }
}
