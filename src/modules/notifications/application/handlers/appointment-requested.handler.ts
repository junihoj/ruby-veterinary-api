import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AppointmentRequested } from '../../../care-coordination/application/events/appointment-requested.event';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(AppointmentRequested)
export class AppointmentRequestedNotificationHandler implements IEventHandler<AppointmentRequested> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: AppointmentRequested): Promise<void> {
    const payload = event.payload;
    await this.events.send(
      event,
      'appointment-request-received',
      {
        id: '',
        email: payload.contactEmail,
        name: payload.contactName,
      },
      this.contexts.appointmentOwner(payload),
    );
  }
}
