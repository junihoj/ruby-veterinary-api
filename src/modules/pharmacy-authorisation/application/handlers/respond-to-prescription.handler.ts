import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { RespondToPrescriptionCommand } from '../commands/respond-to-prescription.command';
import { toPrescriptionOwnerResponseDto } from '../dto/pharmacy.mapper';
import { PrescriptionOwnerResponseDto } from '../dto/pharmacy.responses.dto';
import { PrescriptionOwnerResponded } from '../events/prescription-owner-responded.event';
import { notFound, stateConflict } from '../errors';
import { PrescriptionRequestRepository } from '../../infrastructure/repositories/prescription-request.repository';

/**
 * POST /prescriptions/{id}/responses (M11) — owner-scoped, never staff. An
 * answer is accepted only while the request is `queried` and only from the
 * owner; it appends a response row, an `rx_audit_log` `client_responded`
 * entry, and publishes `PrescriptionOwnerResponded` (ids only, never the
 * body).
 */
@CommandHandler(RespondToPrescriptionCommand)
export class RespondToPrescriptionHandler implements ICommandHandler<RespondToPrescriptionCommand> {
  constructor(
    private readonly requests: PrescriptionRequestRepository,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(
    command: RespondToPrescriptionCommand,
  ): Promise<PrescriptionOwnerResponseDto> {
    const requestId = PrefixedId.tryAnyToUuid(command.prescriptionRequestId);
    if (!requestId) throw notFound('Prescription request not found.');

    const result = await this.requests.recordOwnerResponse({
      requestId,
      ownerUserId: command.ownerUserId,
      body: command.body,
    });
    if (!result) {
      // Foreign/unknown requests are indistinguishable (no existence leak);
      // a request that is not `queried` is a documented 409.
      const existing = await this.requests.findById(requestId);
      if (!existing || existing.userId !== command.ownerUserId) {
        throw notFound('Prescription request not found.');
      }
      throw stateConflict(
        'This prescription request is not awaiting a response.',
      );
    }

    await this.events
      .publish(
        new PrescriptionOwnerResponded(
          {
            prescriptionRequestId: PrefixedId.format(
              'prescriptionRequest',
              requestId,
            ),
            orderId: PrefixedId.format('order', result.orderId),
            ownerUserId: PrefixedId.format('user', command.ownerUserId),
          },
          {
            aggregateType: 'PrescriptionRequest',
            aggregateId: requestId,
          },
        ),
      )
      .catch(() => {
        // The outbox is durable; a publish failure must not lose the answer.
      });

    return toPrescriptionOwnerResponseDto(result.response);
  }
}
