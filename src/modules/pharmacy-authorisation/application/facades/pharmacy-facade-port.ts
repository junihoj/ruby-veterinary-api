import type { ApprovePrescriptionCommand } from '../commands/approve-prescription.command';
import type { ExpirePrescriptionDecisionsCommand } from '../commands/expire-prescription-decisions.command';
import type { QueryPrescriptionCommand } from '../commands/query-prescription.command';
import type { RejectPrescriptionCommand } from '../commands/reject-prescription.command';
import type { RespondToPrescriptionCommand } from '../commands/respond-to-prescription.command';
import type { SubmitPrescriptionHoldCommand } from '../commands/submit-prescription-hold.command';
import type {
  PagedResult,
  PrescriptionAuditEntryDto,
  PrescriptionOwnerResponseDto,
  PrescriptionQueueItemDto,
  PrescriptionRequestDto,
  PrescriptionRequestDetailDto,
} from '../dto/pharmacy.responses.dto';
import type { GetPrescriptionRequestQuery } from '../queries/get-prescription-request.query';
import type { ListPrescriptionAuditQuery } from '../queries/list-prescription-audit.query';
import type { ListPrescriptionQueueQuery } from '../queries/list-prescription-queue.query';

export interface PharmacyDashboardCounts {
  pending: number;
  queried: number;
  oldestPendingAgeSeconds: number | null;
}

export interface PharmacySlaBreach {
  prescriptionRequestId: string;
  orderId: string;
  status: string;
  requestedAt: string;
  ageHours: number;
}

/**
 * Public API of the PharmacyAuthorisation context (§6.1). Other modules depend only on this
 * abstract port, bound to the concrete facade with `useExisting` (§3).
 *
 * Schema: pharmacy. Consumers:
 * - commerce — `submitHold` places the Rx hold at checkout, `getOrderStatus`
 *   fills `OrderDto.prescriptionStatus`, `isApproved` gates the capture
 *   release to `paid` (Flow 4: commerce never reads the pharmacy schema).
 */
export interface PharmacyExportData {
  prescriptionRequests: Array<Record<string, unknown>>;
}
export abstract class PharmacyFacadePort {
  /** Checkout places the hold synchronously (Flow 4); idempotent per order. */
  abstract submitHold(
    command: SubmitPrescriptionHoldCommand,
  ): Promise<PrescriptionRequestDto[]>;
  abstract listQueue(
    query: ListPrescriptionQueueQuery,
  ): Promise<PagedResult<PrescriptionQueueItemDto>>;
  abstract getRequest(
    query: GetPrescriptionRequestQuery,
  ): Promise<PrescriptionRequestDetailDto>;
  abstract listAudit(
    query: ListPrescriptionAuditQuery,
  ): Promise<PagedResult<PrescriptionAuditEntryDto>>;
  abstract approve(
    command: ApprovePrescriptionCommand,
  ): Promise<PrescriptionRequestDto>;
  abstract reject(
    command: RejectPrescriptionCommand,
  ): Promise<PrescriptionRequestDto>;
  abstract query(
    command: QueryPrescriptionCommand,
  ): Promise<PrescriptionRequestDto>;
  /** Owner answers a queried request (M11; never a staff decision). */
  abstract respond(
    command: RespondToPrescriptionCommand,
  ): Promise<PrescriptionOwnerResponseDto>;
  /** Aggregate Rx state of an order, or null when the order has no Rx lines. */
  abstract getOrderStatus(orderId: string): Promise<string | null>;
  /** True when every prescription request of the order is approved. */
  abstract isApproved(orderId: string): Promise<boolean>;

  /** M10 dashboard + SLA monitoring reads. */
  abstract getDashboardCounts(): Promise<PharmacyDashboardCounts>;
  abstract listSlaBreaches(hours: number): Promise<PharmacySlaBreach[]>;

  /** M11 decision-expiry housekeeping: affected orders to cancel. */
  abstract expireDecisions(
    command: ExpirePrescriptionDecisionsCommand,
  ): Promise<Array<{ orderId: string; userId: string }>>;

  /** M14 privacy: data-export section and retention-aware deletion handling. */
  abstract exportPharmacyData(userId: string): Promise<PharmacyExportData>;
  abstract applyAccountDeletion(userId: string): Promise<void>;
}
