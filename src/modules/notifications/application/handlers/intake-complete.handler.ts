import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { IntakeComplete } from '../../../care-coordination/application/events/intake-complete.event';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(IntakeComplete)
export class IntakeCompleteNotificationHandler implements IEventHandler<IntakeComplete> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: IntakeComplete): Promise<void> {
    const payload = event.payload;
    await this.events.send(
      event,
      'intake-accepted',
      {
        id: '',
        email: payload.contactEmail,
        name: payload.contactName,
      },
      this.contexts.intakeAccepted(payload),
    );
  }
}
