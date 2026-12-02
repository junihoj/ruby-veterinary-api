import type { AuditLogPageDto } from '../dto/audit-log.dto';
import type { ListAuditLogQuery } from '../queries/list-audit-log.query';

/**
 * Public API of the Operations context (§6.1). Other modules depend only on this
 * abstract port, bound to the concrete facade with `useExisting` (§3).
 *
 * M8: staff audit trail reads. Schema: operations. Consumers: staff back office
 * only (leaf).
 */
export abstract class OperationsFacadePort {
  abstract listAuditLog(query: ListAuditLogQuery): Promise<AuditLogPageDto>;
}
