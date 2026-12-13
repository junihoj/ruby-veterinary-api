import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import {
  StaffInvited,
  StaffRoleGranted,
  StaffRoleRevoked,
} from '../../../identity/application/events/staff.events';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(StaffInvited)
export class StaffInvitedNotificationHandler implements IEventHandler<StaffInvited> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: StaffInvited): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'staff-invitation',
      recipient,
      this.contexts.staffInvitation({
        email: event.payload.email,
        displayName: event.payload.displayName,
        invitationUrl: event.payload.invitationUrl,
        expiresAt: event.payload.expiresAt,
      }),
    );
  }
}

@EventsHandler(StaffRoleGranted)
export class StaffRoleGrantedNotificationHandler implements IEventHandler<StaffRoleGranted> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: StaffRoleGranted): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'staff-role-changed',
      recipient,
      this.contexts.staffRoleChanged(recipient.name, event.payload.role, true),
    );
  }
}

@EventsHandler(StaffRoleRevoked)
export class StaffRoleRevokedNotificationHandler implements IEventHandler<StaffRoleRevoked> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: StaffRoleRevoked): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'staff-role-changed',
      recipient,
      this.contexts.staffRoleChanged(recipient.name, event.payload.role, false),
    );
  }
}
