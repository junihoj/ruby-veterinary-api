import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ClinicContentFacade } from './application/facades/clinic-content-facade';
import { ClinicContentFacadePort } from './application/facades/clinic-content-facade-port';
import { ClinicRepository } from './infrastructure/repositories/clinic.repository';
import { ServiceRepository } from './infrastructure/repositories/service.repository';
import { StaffRepository } from './infrastructure/repositories/staff.repository';
import { HoursRepository } from './infrastructure/repositories/hours.repository';
import { DocumentRepository } from './infrastructure/repositories/document.repository';
import { GetClinicHoursHandler } from './application/handlers/get-clinic-hours.handler';
import { GetClinicContactHandler } from './application/handlers/get-clinic-contact.handler';
import { ListServicesHandler } from './application/handlers/list-services.handler';
import { GetServiceHandler } from './application/handlers/get-service.handler';
import { ListStaffHandler } from './application/handlers/list-staff.handler';
import { GetStaffProfileByIdHandler } from './application/handlers/get-staff-profile-by-id.handler';
import { GetStaffProfileBySlugHandler } from './application/handlers/get-staff-profile-by-slug.handler';
import { GetStaffProfileByUserIdHandler } from './application/handlers/get-staff-profile-by-user-id.handler';
import { ListStaffProfilesByIdsHandler } from './application/handlers/list-staff-profiles-by-ids.handler';
import { ListDocumentsHandler } from './application/handlers/list-documents.handler';
import { GetDocumentDownloadHandler } from './application/handlers/get-document-download.handler';
import { ClinicContentController } from './presentation/clinic-content.controller';
import { AdminClinicContentController } from './presentation/admin-clinic-content.controller';
import { ClinicAdminService } from './application/services/clinic-admin.service';
import { ContentMediaCleanupJob } from './application/jobs/content-media-cleanup.job';

/**
 * Clinic Content bounded context (schema: content) — M2: seven sessionless
 * public reads (clinic-content.yaml), CDN-cacheable.
 */
@Module({
  imports: [CqrsModule],
  controllers: [ClinicContentController, AdminClinicContentController],
  providers: [
    ClinicAdminService,
    ContentMediaCleanupJob,
    ClinicContentFacade,
    { provide: ClinicContentFacadePort, useExisting: ClinicContentFacade },
    ClinicRepository,
    ServiceRepository,
    StaffRepository,
    HoursRepository,
    DocumentRepository,
    GetClinicHoursHandler,
    GetClinicContactHandler,
    ListServicesHandler,
    GetServiceHandler,
    ListStaffHandler,
    GetStaffProfileByIdHandler,
    GetStaffProfileBySlugHandler,
    GetStaffProfileByUserIdHandler,
    ListStaffProfilesByIdsHandler,
    ListDocumentsHandler,
    GetDocumentDownloadHandler,
  ],
  exports: [ClinicContentFacadePort],
})
export class ClinicContentModule {}
