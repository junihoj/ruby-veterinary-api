import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { ClientRecordsApplicationModule } from '../client-patient-records/client-records-application.module';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsFacade } from './application/facades/notifications-facade';
import { NotificationsFacadePort } from './application/facades/notifications-facade-port';
import { AppointmentRequestedNotificationHandler } from './application/handlers/appointment-requested.handler';
import { IntakeCompleteNotificationHandler } from './application/handlers/intake-complete.handler';
import { IntakeSubmittedNotificationHandler } from './application/handlers/intake-submitted.handler';
import {
  NewsletterSubscribedNotificationHandler,
  NewsletterSubscriptionRequestedNotificationHandler,
} from './application/handlers/newsletter-notification.handlers';
import {
  PrescriptionApprovedNotificationHandler,
  PrescriptionQueriedNotificationHandler,
  PrescriptionRejectedNotificationHandler,
  PrescriptionRequestedNotificationHandler,
} from './application/handlers/prescription-notification.handlers';
import {
  DownloadGrantIssuedNotificationHandler,
  OrderCancelledNotificationHandler,
  OrderFulfilmentAdvancedNotificationHandler,
  OrderPaymentLinkNotificationHandler,
  OrderPlacedNotificationHandler,
  OrderRefundedNotificationHandler,
  PaymentCapturedNotificationHandler,
  PaymentFailedNotificationHandler,
  SubscriptionActivatedNotificationHandler,
  SubscriptionCancelledNotificationHandler,
  SubscriptionPausedNotificationHandler,
  SubscriptionRenewalFailedNotificationHandler,
} from './application/handlers/commerce-notification.handlers';
import {
  StaffInvitedNotificationHandler,
  StaffRoleGrantedNotificationHandler,
  StaffRoleRevokedNotificationHandler,
} from './application/handlers/staff-notification.handlers';
import {
  ClientEmailVerifiedNotificationHandler,
  ClientRegisteredNotificationHandler,
  DataExportReadyNotificationHandler,
  EmailVerificationRequestedNotificationHandler,
  PasswordChangedNotificationHandler,
  PasswordResetRequestedNotificationHandler,
} from './application/handlers/identity-notification.handlers';
import { NotificationContextFactory } from './application/services/notification-context.factory';
import { NotificationEventService } from './application/services/notification-event.service';
import { NotificationsService } from './application/services/notifications.service';
import { NotificationDeliveryWorker } from './application/workers/notification-delivery.worker';
import { ConsoleEmailAdapter } from './infrastructure/email/console-email.adapter';
import { EmailPort } from './infrastructure/email/email.port';
import { NodemailerEmailAdapter } from './infrastructure/email/nodemailer-email.adapter';
import { NotificationDeliveryRepository } from './infrastructure/repositories/notification-delivery.repository';
import { StaffRecipientRepository } from './infrastructure/repositories/staff-recipient.repository';
import { SuppressionRepository } from './infrastructure/repositories/suppression.repository';
import { TemplateRenderer } from './infrastructure/templates/template-renderer';
import { AdminNotificationDeliveriesController } from './presentation/admin-notification-deliveries.controller';

const EVENT_HANDLERS = [
  AppointmentRequestedNotificationHandler,
  IntakeSubmittedNotificationHandler,
  IntakeCompleteNotificationHandler,
  PrescriptionRequestedNotificationHandler,
  PrescriptionApprovedNotificationHandler,
  PrescriptionRejectedNotificationHandler,
  PrescriptionQueriedNotificationHandler,
  NewsletterSubscriptionRequestedNotificationHandler,
  NewsletterSubscribedNotificationHandler,
  OrderPlacedNotificationHandler,
  OrderPaymentLinkNotificationHandler,
  PaymentCapturedNotificationHandler,
  PaymentFailedNotificationHandler,
  OrderFulfilmentAdvancedNotificationHandler,
  OrderCancelledNotificationHandler,
  OrderRefundedNotificationHandler,
  DownloadGrantIssuedNotificationHandler,
  SubscriptionActivatedNotificationHandler,
  SubscriptionRenewalFailedNotificationHandler,
  SubscriptionPausedNotificationHandler,
  SubscriptionCancelledNotificationHandler,
  StaffInvitedNotificationHandler,
  StaffRoleGrantedNotificationHandler,
  StaffRoleRevokedNotificationHandler,
  ClientRegisteredNotificationHandler,
  ClientEmailVerifiedNotificationHandler,
  EmailVerificationRequestedNotificationHandler,
  PasswordResetRequestedNotificationHandler,
  PasswordChangedNotificationHandler,
  DataExportReadyNotificationHandler,
];

/**
 * Notifications bounded context (schema: notifications) — M9 owns the email
 * transport, strict template rendering, durable deliveries/suppressions, the
 * pg-boss worker, and admin visibility. Other contexts interact only through
 * NotificationsFacadePort or integration events.
 */
@Module({
  imports: [CqrsModule, IdentityModule, ClientRecordsApplicationModule],
  controllers: [AdminNotificationDeliveriesController],
  providers: [
    TemplateRenderer,
    NotificationDeliveryRepository,
    SuppressionRepository,
    StaffRecipientRepository,
    NotificationContextFactory,
    NotificationEventService,
    NotificationsService,
    NotificationDeliveryWorker,
    ...EVENT_HANDLERS,
    {
      provide: EmailPort,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): EmailPort =>
        config.email.transport === 'console'
          ? new ConsoleEmailAdapter()
          : new NodemailerEmailAdapter(config),
    },
    NotificationsFacade,
    { provide: NotificationsFacadePort, useExisting: NotificationsFacade },
  ],
  exports: [NotificationsFacadePort, EmailPort],
})
export class NotificationsModule {}
