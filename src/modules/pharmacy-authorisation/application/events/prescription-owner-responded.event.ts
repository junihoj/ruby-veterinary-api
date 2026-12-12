import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface PrescriptionOwnerRespondedPayload {
  prescriptionRequestId: string;
  orderId: string;
  ownerUserId: string;
  /** Never carries the response body (ids-only rule). */
}

/** An owner answered a queried prescription request (M11). */
export class PrescriptionOwnerResponded extends IntegrationEvent<PrescriptionOwnerRespondedPayload> {
  readonly eventName = 'PrescriptionOwnerResponded';
}
