import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditInterceptor } from '../../shared/cross-cutting/audit.interceptor';
import { CareMessagingModule } from '../care-messaging/care-messaging.module';
import { CareCoordinationModule } from '../care-coordination/care-coordination.module';
import { CommerceModule } from '../commerce/commerce.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PharmacyAuthorisationModule } from '../pharmacy-authorisation/pharmacy-authorisation.module';
import { PublishingModule } from '../publishing/publishing.module';
import { AlertService } from './application/alert.service';
import { AuditLogService } from './application/audit-log.service';
import { DashboardService } from './application/dashboard.service';
import { OperationsFacade } from './application/facades/operations-facade';
import { OperationsFacadePort } from './application/facades/operations-facade-port';
import {
  AiProviderUnavailableAlertHandler,
  AlertRaisedAlertHandler,
  AppointmentRequestedAlertHandler,
  EmergencyDetectedAlertHandler,
  HandoffRequestedAlertHandler,
  HistoryUploadReceivedAlertHandler,
  IntakeSubmittedAlertHandler,
  OutboxEventDeadAlertHandler,
  PaymentFailedAlertHandler,
  PaymentWebhookRejectedAlertHandler,
  PrivateDataDetectedAlertHandler,
  SubscriptionRenewalFailedAlertHandler,
} from './application/handlers/alert-producers.handlers';
import { LowStockScanJob } from './application/jobs/low-stock-scan.job';
import { PharmacySlaScanJob } from './application/jobs/pharmacy-sla-scan.job';
import { AlertRepository } from './infrastructure/repositories/alert.repository';
import { AuditLogRepository } from './infrastructure/repositories/audit-log.repository';
import { AdminAlertsController } from './presentation/admin-alerts.controller';
import { AdminAuditLogController } from './presentation/admin-audit-log.controller';
import { AdminDashboardController } from './presentation/admin-dashboard.controller';

const ALERT_PRODUCERS = [
  AiProviderUnavailableAlertHandler,
  AppointmentRequestedAlertHandler,
  IntakeSubmittedAlertHandler,
  HistoryUploadReceivedAlertHandler,
  EmergencyDetectedAlertHandler,
  PrivateDataDetectedAlertHandler,
  HandoffRequestedAlertHandler,
  PaymentFailedAlertHandler,
  PaymentWebhookRejectedAlertHandler,
  SubscriptionRenewalFailedAlertHandler,
  OutboxEventDeadAlertHandler,
  AlertRaisedAlertHandler,
];

/**
 * Operations bounded context (schema: operations) — M8 audit trail + M10 alert
 * state, live dashboard, and monitoring jobs. Operations is a leaf consumer:
 * it reads other contexts only through their public facade ports and is the
 * single writer of `operations.alerts`.
 */
@Module({
  imports: [
    CareCoordinationModule,
    CommerceModule,
    PharmacyAuthorisationModule,
    NotificationsModule,
    PublishingModule,
    CareMessagingModule,
  ],
  controllers: [
    AdminAuditLogController,
    AdminAlertsController,
    AdminDashboardController,
  ],
  providers: [
    AuditLogRepository,
    AuditLogService,
    AlertRepository,
    AlertService,
    DashboardService,
    ...ALERT_PRODUCERS,
    PharmacySlaScanJob,
    LowStockScanJob,
    OperationsFacade,
    { provide: OperationsFacadePort, useExisting: OperationsFacade },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [OperationsFacadePort],
})
export class OperationsModule {}
