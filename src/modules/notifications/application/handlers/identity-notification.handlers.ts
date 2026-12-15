import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import {
  ClientEmailVerified,
  ClientRegistered,
  DataExportReady,
  EmailVerificationRequested,
  PasswordChanged,
  PasswordResetRequested,
} from '../../../identity/application/events/account.events';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(ClientRegistered)
export class ClientRegisteredNotificationHandler implements IEventHandler<ClientRegistered> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: ClientRegistered): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'account-welcome',
      recipient,
      this.contexts.accountWelcome(recipient.name, recipient.email),
    );
  }
}

@EventsHandler(EmailVerificationRequested)
export class EmailVerificationRequestedNotificationHandler implements IEventHandler<EmailVerificationRequested> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: EmailVerificationRequested): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'email-verification',
      recipient,
      this.contexts.emailVerification(event.payload, recipient.name),
    );
  }
}

@EventsHandler(PasswordResetRequested)
export class PasswordResetRequestedNotificationHandler implements IEventHandler<PasswordResetRequested> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PasswordResetRequested): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'password-reset',
      recipient,
      this.contexts.passwordReset(event.payload, recipient.name),
    );
  }
}

@EventsHandler(PasswordChanged)
export class PasswordChangedNotificationHandler implements IEventHandler<PasswordChanged> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PasswordChanged): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'password-changed',
      recipient,
      this.contexts.passwordChanged(recipient.name, recipient.email),
    );
  }
}

@EventsHandler(DataExportReady)
export class DataExportReadyNotificationHandler implements IEventHandler<DataExportReady> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: DataExportReady): Promise<void> {
    const recipient = await this.events.user(event.payload.userId);
    if (!recipient) return;
    await this.events.send(
      event,
      'data-export-ready',
      recipient,
      this.contexts.dataExportReady(
        event.payload,
        recipient.name,
        recipient.email,
      ),
    );
  }
}

@EventsHandler(ClientEmailVerified)
export class ClientEmailVerifiedNotificationHandler implements IEventHandler<ClientEmailVerified> {
  // M14: verification is recorded by the audit trail; no customer email is
  // sent for this event in v1.
  handle(): void {
    // intentionally empty
  }
}
