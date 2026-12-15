import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { TokenVersionStore } from '../../../../shared/auth/token-version.store';
import { UserRepository } from '../../infrastructure/repositories/user.repository';
import { SessionRepository } from '../../infrastructure/repositories/session.repository';
import { DataExportRequestRepository } from '../../infrastructure/repositories/data-export.repository';
import { DeletionRequestRepository } from '../../infrastructure/repositories/deletion-request.repository';
import { AccountDeletionRequested } from '../events/account.events';

export const DATA_EXPORT_JOB = 'identity.data-export';

export class RequestDataExportCommand {
  constructor(public readonly userId: string) {}
}

export class RequestAccountDeletionCommand {
  constructor(public readonly userId: string) {}
}

@CommandHandler(RequestDataExportCommand)
export class RequestDataExportHandler implements ICommandHandler<RequestDataExportCommand> {
  constructor(
    private readonly exports: DataExportRequestRepository,
    private readonly jobs: JobsPort,
  ) {}

  async execute(
    command: RequestDataExportCommand,
  ): Promise<{ status: 'queued' }> {
    const existing = await this.exports.findActiveForUser(command.userId);
    if (existing) return { status: 'queued' };

    const row = await this.exports.create(command.userId);
    await this.jobs.enqueue(
      DATA_EXPORT_JOB,
      { requestId: row.id, userId: command.userId },
      { singletonKey: `identity-data-export:${command.userId}` },
    );
    return { status: 'queued' };
  }
}

@CommandHandler(RequestAccountDeletionCommand)
export class RequestAccountDeletionHandler implements ICommandHandler<RequestAccountDeletionCommand> {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly deletions: DeletionRequestRepository,
    private readonly uow: UnitOfWork,
    private readonly events: IntegrationEventPublisher,
    private readonly tokenVersions: TokenVersionStore,
  ) {}

  async execute(
    command: RequestAccountDeletionCommand,
  ): Promise<{ status: 'requested' }> {
    let bumpedVersion: number | null = null;

    await this.uow.run(async (tx) => {
      const existing = await this.deletions.findByUserId(command.userId, tx);
      if (existing) return;

      const request = await this.deletions.createIfAbsent(command.userId, tx);
      const user = await this.users.disableForDeletion(command.userId, tx);
      await this.sessions.revokeAllForUser(command.userId, tx);
      await this.events.publish(
        new AccountDeletionRequested(
          {
            userId: PrefixedId.format('user', command.userId),
            requestId: request.id,
          },
          { aggregateType: 'User', aggregateId: command.userId },
        ),
        tx,
      );
      bumpedVersion = user.tokenVersion;
    });

    if (bumpedVersion !== null) {
      this.tokenVersions.invalidate(command.userId, bumpedVersion);
    }
    return { status: 'requested' };
  }
}
