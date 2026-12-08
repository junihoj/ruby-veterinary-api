import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditInterceptor } from '../../shared/cross-cutting/audit.interceptor';
import { AuditLogService } from './application/audit-log.service';
import { AlertRaisedHandler } from './application/handlers/alert-raised.handler';
import { OperationsFacade } from './application/facades/operations-facade';
import { OperationsFacadePort } from './application/facades/operations-facade-port';
import { AuditLogRepository } from './infrastructure/repositories/audit-log.repository';
import { AdminAuditLogController } from './presentation/admin-audit-log.controller';

/**
 * Operations bounded context (schema: operations) — M8 audit trail. The global
 * interceptor writes every staff mutation; the admin controller exposes the
 * append-only trail to audit:read.
 */
@Module({
  controllers: [AdminAuditLogController],
  providers: [
    AuditLogRepository,
    AuditLogService,
    AlertRaisedHandler,
    OperationsFacade,
    { provide: OperationsFacadePort, useExisting: OperationsFacade },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [OperationsFacadePort],
})
export class OperationsModule {}
