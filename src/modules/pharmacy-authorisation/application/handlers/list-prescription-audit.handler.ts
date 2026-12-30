import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { parseCursor } from '../../../../shared/cross-cutting/pagination';
import { ListPrescriptionAuditQuery } from '../queries/list-prescription-audit.query';
import { toPrescriptionAuditEntryDto } from '../dto/pharmacy.mapper';
import {
  PagedResult,
  PrescriptionAuditEntryDto,
} from '../dto/pharmacy.responses.dto';
import { notFound } from '../errors';
import { PrescriptionRequestRepository } from '../../infrastructure/repositories/prescription-request.repository';
import { RxAuditRepository } from '../../infrastructure/repositories/rx-audit.repository';

/**
 * GET /prescriptions/{id}/audit - read-only page of the append-only
 * pharmacy.rx_audit_log trail, newest first. Unlike the detail read it never
 * appends a `viewed` row and never mutates state.
 */
@QueryHandler(ListPrescriptionAuditQuery)
export class ListPrescriptionAuditHandler implements IQueryHandler<ListPrescriptionAuditQuery> {
  constructor(
    private readonly requests: PrescriptionRequestRepository,
    private readonly audit: RxAuditRepository,
  ) {}

  async execute(
    query: ListPrescriptionAuditQuery,
  ): Promise<PagedResult<PrescriptionAuditEntryDto>> {
    const uuid = PrefixedId.tryAnyToUuid(query.id);
    if (uuid === null) throw notFound('Prescription request not found.');
    const request = await this.requests.findById(uuid);
    if (!request) throw notFound('Prescription request not found.');

    const cursor = parseCursor(query.cursor ?? undefined);
    const rows = await this.audit.listByRequest(uuid, query.limit, cursor);
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page[page.length - 1];

    return {
      data: page.map(toPrescriptionAuditEntryDto),
      nextCursor:
        hasMore && last
          ? PrefixedId.format('prescriptionAudit', last.id)
          : null,
      hasMore,
    };
  }
}
