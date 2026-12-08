import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { IntakeSubmitted } from '../../../care-coordination/application/events/intake-submitted.event';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(IntakeSubmitted)
export class IntakeSubmittedNotificationHandler implements IEventHandler<IntakeSubmitted> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: IntakeSubmitted): Promise<void> {
    const payload = event.payload;
    await this.events.send(
      event,
      'intake-received',
      {
        id: '',
        email: payload.contactEmail,
        name: payload.contactName,
      },
      this.contexts.intakeOwner(payload),
    );
  }
}
