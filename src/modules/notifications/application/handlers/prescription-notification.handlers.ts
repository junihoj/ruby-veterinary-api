import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { PrescriptionRequested } from '../../../pharmacy-authorisation/application/events/prescription-requested.event';
import { PrescriptionApproved } from '../../../pharmacy-authorisation/application/events/prescription-approved.event';
import { PrescriptionRejected } from '../../../pharmacy-authorisation/application/events/prescription-rejected.event';
import { PrescriptionQueried } from '../../../pharmacy-authorisation/application/events/prescription-queried.event';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(PrescriptionRequested)
export class PrescriptionRequestedNotificationHandler implements IEventHandler<PrescriptionRequested> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PrescriptionRequested): Promise<void> {
    const payload = event.payload;
    const owner = await this.events.user(payload.ownerUserId);
    if (!owner) return;
    const petName = await this.events.petName(payload.petId);
    await this.events.send(
      event,
      'prescription-submitted',
      owner,
      this.contexts.prescriptionOwner(
        'submitted',
        payload,
        petName,
        owner.name,
      ),
    );

    const vet = await this.events.user(payload.veterinarianUserId);
    if (vet && vet.email !== owner.email) {
      await this.events.send(
        event,
        'prescription-submitted',
        vet,
        this.contexts.prescriptionStaff(payload, owner.name, petName),
      );
    }
  }
}

@EventsHandler(PrescriptionApproved)
export class PrescriptionApprovedNotificationHandler implements IEventHandler<PrescriptionApproved> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PrescriptionApproved): Promise<void> {
    const payload = event.payload;
    const owner = await this.events.user(payload.ownerUserId);
    if (!owner) return;
    const petName = await this.events.petName(payload.petId);
    await this.events.send(
      event,
      'prescription-approved',
      owner,
      this.contexts.prescriptionOwner('approved', payload, petName, owner.name),
    );
  }
}

@EventsHandler(PrescriptionRejected)
export class PrescriptionRejectedNotificationHandler implements IEventHandler<PrescriptionRejected> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PrescriptionRejected): Promise<void> {
    const payload = event.payload;
    const owner = await this.events.user(payload.ownerUserId);
    if (!owner) return;
    const petName = await this.events.petName(payload.petId);
    await this.events.send(
      event,
      'prescription-rejected',
      owner,
      this.contexts.prescriptionOwner('rejected', payload, petName, owner.name),
    );
  }
}

@EventsHandler(PrescriptionQueried)
export class PrescriptionQueriedNotificationHandler implements IEventHandler<PrescriptionQueried> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PrescriptionQueried): Promise<void> {
    const payload = event.payload;
    const owner = await this.events.user(payload.ownerUserId);
    if (!owner) return;
    const petName = await this.events.petName(payload.petId);
    await this.events.send(
      event,
      'prescription-queried',
      owner,
      this.contexts.prescriptionOwner('queried', payload, petName, owner.name),
    );
  }
}
