import { Injectable } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApprovePrescriptionCommand } from '../commands/approve-prescription.command';
import { ExpirePrescriptionDecisionsCommand } from '../commands/expire-prescription-decisions.command';
import { QueryPrescriptionCommand } from '../commands/query-prescription.command';
import { RejectPrescriptionCommand } from '../commands/reject-prescription.command';
import { RespondToPrescriptionCommand } from '../commands/respond-to-prescription.command';
import { SubmitPrescriptionHoldCommand } from '../commands/submit-prescription-hold.command';
import {
  PagedResult,
  PrescriptionAuditEntryDto,
  PrescriptionOwnerResponseDto,
  PrescriptionQueueItemDto,
  PrescriptionRequestDto,
  PrescriptionRequestDetailDto,
} from '../dto/pharmacy.responses.dto';
import { GetPrescriptionRequestQuery } from '../queries/get-prescription-request.query';
import { ListPrescriptionAuditQuery } from '../queries/list-prescription-audit.query';
import {
  GetOrderPrescriptionStatusQuery,
  IsOrderApprovedQuery,
} from '../queries/order-prescription-state.query';
import { ListPrescriptionQueueQuery } from '../queries/list-prescription-queue.query';
import { PharmacyFacadePort } from './pharmacy-facade-port';
import {
  PharmacyDashboardCounts,
  PharmacySlaBreach,
} from './pharmacy-facade-port';
import { PharmacyDashboardRepository } from '../../infrastructure/repositories/pharmacy-dashboard.repository';
import { PharmacyAccountDataRepository } from '../../infrastructure/repositories/account-data.repository';
import { PharmacyExportData } from './pharmacy-facade-port';

/**
 * Concrete facade for the PharmacyAuthorisation context (§3). Body is bus
 * delegation only — no business logic. Handlers own the behaviour.
 */
@Injectable()
export class PharmacyAuthorisationFacade extends PharmacyFacadePort {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
    private readonly dashboard: PharmacyDashboardRepository,
    private readonly accountData: PharmacyAccountDataRepository,
  ) {
    super();
  }

  submitHold(
    command: SubmitPrescriptionHoldCommand,
  ): Promise<PrescriptionRequestDto[]> {
    return this.commands.execute(command);
  }
  listQueue(
    query: ListPrescriptionQueueQuery,
  ): Promise<PagedResult<PrescriptionQueueItemDto>> {
    return this.queries.execute(query);
  }
  getRequest(
    query: GetPrescriptionRequestQuery,
  ): Promise<PrescriptionRequestDetailDto> {
    return this.queries.execute(query);
  }
  listAudit(
    query: ListPrescriptionAuditQuery,
  ): Promise<PagedResult<PrescriptionAuditEntryDto>> {
    return this.queries.execute(query);
  }
  approve(
    command: ApprovePrescriptionCommand,
  ): Promise<PrescriptionRequestDto> {
    return this.commands.execute(command);
  }
  reject(command: RejectPrescriptionCommand): Promise<PrescriptionRequestDto> {
    return this.commands.execute(command);
  }
  query(command: QueryPrescriptionCommand): Promise<PrescriptionRequestDto> {
    return this.commands.execute(command);
  }
  respond(
    command: RespondToPrescriptionCommand,
  ): Promise<PrescriptionOwnerResponseDto> {
    return this.commands.execute(command);
  }
  getOrderStatus(orderId: string): Promise<string | null> {
    return this.queries.execute(new GetOrderPrescriptionStatusQuery(orderId));
  }
  isApproved(orderId: string): Promise<boolean> {
    return this.queries.execute(new IsOrderApprovedQuery(orderId));
  }
  getDashboardCounts(): Promise<PharmacyDashboardCounts> {
    return this.dashboard.getCounts();
  }
  listSlaBreaches(hours: number): Promise<PharmacySlaBreach[]> {
    return this.dashboard.listSlaBreaches(hours);
  }
  expireDecisions(
    command: ExpirePrescriptionDecisionsCommand,
  ): Promise<Array<{ orderId: string; userId: string }>> {
    return this.commands.execute(command);
  }

  exportPharmacyData(userId: string): Promise<PharmacyExportData> {
    return this.accountData.exportByUserId(userId);
  }

  async applyAccountDeletion(userId: string): Promise<void> {
    await this.accountData.applyDeletion();
    void userId;
  }
}
