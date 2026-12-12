import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ExpirePrescriptionDecisionsCommand } from '../commands/expire-prescription-decisions.command';
import { PrescriptionRequestRepository } from '../../infrastructure/repositories/prescription-request.repository';

/**
 * M11 decision-expiry unit: cancels every `pending|queried` request older than
 * the configured window and returns the distinct orders the Commerce expiry
 * job must cancel and release.
 */
@CommandHandler(ExpirePrescriptionDecisionsCommand)
export class ExpirePrescriptionDecisionsHandler implements ICommandHandler<ExpirePrescriptionDecisionsCommand> {
  constructor(private readonly requests: PrescriptionRequestRepository) {}

  execute(
    command: ExpirePrescriptionDecisionsCommand,
  ): Promise<Array<{ orderId: string; userId: string }>> {
    return this.requests.cancelStale(command.olderThan);
  }
}
