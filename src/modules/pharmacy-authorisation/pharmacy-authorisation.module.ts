import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { IdempotencyStore } from '../../shared/idempotency/idempotency.store';
import { ClientPatientRecordsModule } from '../client-patient-records/client-patient-records.module';
import { PharmacyAuthorisationFacade } from './application/facades/pharmacy-authorisation-facade';
import { PharmacyFacadePort } from './application/facades/pharmacy-facade-port';
import { PharmacyAccountDeletionHandler } from './application/handlers/account-deletion.handler';
import { ApprovePrescriptionHandler } from './application/handlers/approve-prescription.handler';
import { ExpirePrescriptionDecisionsHandler } from './application/handlers/expire-prescription-decisions.handler';
import {
  GetOrderPrescriptionStatusHandler,
  IsOrderApprovedHandler,
} from './application/handlers/order-prescription-state.handler';
import { GetPrescriptionRequestHandler } from './application/handlers/get-prescription-request.handler';
import { ListPrescriptionAuditHandler } from './application/handlers/list-prescription-audit.handler';
import { ListPrescriptionQueueHandler } from './application/handlers/list-prescription-queue.handler';
import { QueryPrescriptionHandler } from './application/handlers/query-prescription.handler';
import { RejectPrescriptionHandler } from './application/handlers/reject-prescription.handler';
import { RespondToPrescriptionHandler } from './application/handlers/respond-to-prescription.handler';
import { SubmitPrescriptionHoldHandler } from './application/handlers/submit-prescription-hold.handler';
import { PharmacyAccountDataRepository } from './infrastructure/repositories/account-data.repository';
import { PatientAssociationRepository } from './infrastructure/repositories/patient-association.repository';
import { PharmacyDashboardRepository } from './infrastructure/repositories/pharmacy-dashboard.repository';
import { PrescriptionDecisionRepository } from './infrastructure/repositories/prescription-decision.repository';
import { PrescriptionRequestRepository } from './infrastructure/repositories/prescription-request.repository';
import { RxAuditRepository } from './infrastructure/repositories/rx-audit.repository';
import { PrescriptionsController } from './presentation/prescriptions.controller';

/** M5: the pharmacy review queue, decision handlers, and the checkout hold. */
export const pharmacyHandlers = [
  PharmacyAccountDeletionHandler,
  SubmitPrescriptionHoldHandler,
  ListPrescriptionQueueHandler,
  GetPrescriptionRequestHandler,
  ListPrescriptionAuditHandler,
  ApprovePrescriptionHandler,
  RejectPrescriptionHandler,
  QueryPrescriptionHandler,
  RespondToPrescriptionHandler,
  ExpirePrescriptionDecisionsHandler,
  GetOrderPrescriptionStatusHandler,
  IsOrderApprovedHandler,
];

@Module({
  imports: [CqrsModule, ClientPatientRecordsModule],
  controllers: [PrescriptionsController],
  providers: [
    ...pharmacyHandlers,
    PharmacyAuthorisationFacade,
    { provide: PharmacyFacadePort, useExisting: PharmacyAuthorisationFacade },
    PrescriptionRequestRepository,
    PrescriptionDecisionRepository,
    RxAuditRepository,
    PatientAssociationRepository,
    PharmacyDashboardRepository,
    PharmacyAccountDataRepository,
    IdempotencyStore,
  ],
  exports: [PharmacyFacadePort],
})
export class PharmacyAuthorisationModule {}
