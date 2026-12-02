import { Injectable } from '@nestjs/common';
import { AuditLogService } from '../audit-log.service';
import type { AuditLogPageDto } from '../dto/audit-log.dto';
import type { ListAuditLogQuery } from '../queries/list-audit-log.query';
import { OperationsFacadePort } from './operations-facade-port';

/**
 * Concrete facade for the Operations context (§3). Thin delegation to the
 * audit service — controllers see only this port.
 */
@Injectable()
export class OperationsFacade extends OperationsFacadePort {
  constructor(private readonly audit: AuditLogService) {
    super();
  }

  listAuditLog(query: ListAuditLogQuery): Promise<AuditLogPageDto> {
    return this.audit.list({
      limit: query.limit,
      ...(query.cursor ? { cursor: query.cursor } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
    });
  }
}
