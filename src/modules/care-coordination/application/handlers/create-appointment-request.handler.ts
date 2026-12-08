import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { CreateAppointmentRequestCommand } from '../commands/create-appointment-request.command';
import { CreateAppointmentRequestResultDto } from '../dto/care.responses.dto';
import { AppointmentRequested } from '../events/appointment-requested.event';
import { FormAlertService } from '../form-alert.service';
import { AppointmentRequestRepository } from '../../infrastructure/repositories/appointment-request.repository';

/**
 * POST /appointment-requests (Flow 1): files the owner's request and publishes
 * `AppointmentRequested` in the same transaction. After commit it routes the
 * dashboard/email alerts; the alert step never throws.
 */
@CommandHandler(CreateAppointmentRequestCommand)
export class CreateAppointmentRequestHandler implements ICommandHandler<CreateAppointmentRequestCommand> {
  constructor(
    private readonly requests: AppointmentRequestRepository,
    private readonly alerts: FormAlertService,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(
    command: CreateAppointmentRequestCommand,
  ): Promise<CreateAppointmentRequestResultDto> {
    const { row, id } = await this.uow.run(async (tx) => {
      const created = await this.requests.create(
        {
          userId: command.userId,
          contactName: command.input.contactName,
          contactPhone: command.input.contactPhone,
          contactEmail: command.input.contactEmail,
          petName: command.input.petName,
          petSpecies: command.input.petSpecies ?? null,
          reason: command.input.reason,
          preferredWindowStart: command.input.preferredWindowStart
            ? new Date(command.input.preferredWindowStart)
            : null,
          preferredWindowEnd: command.input.preferredWindowEnd
            ? new Date(command.input.preferredWindowEnd)
            : null,
          urgency: command.input.urgency ?? 'routine',
        },
        tx,
      );
      const prefixedId = PrefixedId.format('appointmentRequest', created.id);
      await this.events.publish(
        new AppointmentRequested({
          appointmentRequestId: prefixedId,
          contactName: created.contactName,
          contactPhone: created.contactPhone,
          contactEmail: created.contactEmail,
          petName: created.petName,
          petSpecies: created.petSpecies,
          reason: created.reason,
          urgency: created.urgency,
          preferredWindowStart: created.preferredWindowStart
            ? created.preferredWindowStart.toISOString()
            : null,
          preferredWindowEnd: created.preferredWindowEnd
            ? created.preferredWindowEnd.toISOString()
            : null,
        }),
        tx,
      );
      return { row: created, id: prefixedId };
    });

    await this.alerts.raise({
      sourceType: 'appointment_request',
      sourceId: row.id,
      templateId: 'appointment-request-staff-alert',
      subject: `Appointment request: ${row.petName} (${row.urgency})`,
      body:
        `${row.contactName} <${row.contactEmail}> · ${row.contactPhone}\n` +
        `Pet: ${row.petName}${row.petSpecies ? ` (${row.petSpecies})` : ''}\n` +
        `Urgency: ${row.urgency}\n\n${row.reason}`,
    });

    return { appointmentRequestId: id, status: row.status };
  }
}
