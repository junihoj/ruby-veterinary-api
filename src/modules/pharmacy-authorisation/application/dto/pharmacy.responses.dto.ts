/**
 * Pharmacy Authorisation response bodies (pharmacy.yaml). Nullable-vs-optional
 * follows the contract: `nullable: true` properties serialise explicit nulls.
 * All dates are ISO strings; ids are prefixed (`rx_`, `rxd_`).
 */

/** `pending | approved | rejected | queried` (terminal states never reopen). */
export type PrescriptionStatus =
  'pending' | 'approved' | 'rejected' | 'queried';

export interface PrescriptionDecisionDto {
  id: string;
  prescriptionRequestId: string;
  decision: 'approve' | 'reject' | 'query';
  reasonCode: string | null;
  reasonText: string | null;
  decidedBy: string;
  decidedAt: string;
}

export interface PrescriptionRequestDto {
  id: string;
  orderId: string;
  orderItemIds: string[];
  userId: string;
  petId: string;
  veterinarianUserId: string;
  status: PrescriptionStatus;
  ownerNote: string | null;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  createdAt: string;
}

export interface PrescriptionQueueItemDto extends PrescriptionRequestDto {
  petName?: string;
  clientName?: string;
}

export interface PrescriptionRequestDetailDto extends PrescriptionRequestDto {
  pet: { id: string; name: string };
  client?: { id: string; displayName: string };
  decisions: PrescriptionDecisionDto[];
  /** Owner answers to a query (M11), oldest first. */
  responses?: PrescriptionOwnerResponseDto[];
  latestResponseAt?: string | null;
}

/** Owner answer to a queried prescription request (M11). */
export interface PrescriptionOwnerResponseDto {
  id: string;
  prescriptionRequestId: string;
  userId: string;
  body: string;
  createdAt: string;
}

/** One append-only pharmacy.rx_audit_log row (newest first in list reads). */
export interface PrescriptionAuditEntryDto {
  id: string;
  prescriptionRequestId: string;
  actorUserId: string;
  /** Raw action code: viewed | decision_recorded | queue_claimed | exported | client_responded. */
  action: string;
  /** Free-form JSON detail snapshot (`detail_json`), null when absent. */
  details: unknown;
  requestId: string | null;
  createdAt: string;
}

/** Shared page shape (commerce/care PagedResult twin). */
export interface PagedResult<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** One Rx line-group of an order, ready for the pharmacy hold. */
export interface SubmitHoldPetGroup {
  /** Bare UUID (callers parse prefixed ids before crossing the port). */
  petId: string;
  /** Bare UUIDs of the order items this group covers. */
  orderItemIds: string[];
}

export interface SubmitHoldInput {
  orderId: string;
  userId: string;
  ownerNote: string | null;
  petGroups: SubmitHoldPetGroup[];
}
