import { Module } from '@nestjs/common';
import { ClientRecordsApplicationModule } from './client-records-application.module';
import { AdminClientsController } from './presentation/admin-clients.controller';
import { AdminPetsController } from './presentation/admin-pets.controller';
import { OwnerPetsController } from './presentation/owner-pets.controller';

/**
 * ClientPatientRecords bounded context (schema: clients) — M4. Owns the HTTP
 * surface for client and patient records: the staff roster (care:write), the
 * owner pet-claim read, medical-history records with presigned uploads, and
 * primary-veterinarian links. Application providers live in
 * ClientRecordsApplicationModule so other contexts do not pull in controllers.
 */
@Module({
  imports: [ClientRecordsApplicationModule],
  controllers: [
    OwnerPetsController,
    AdminClientsController,
    AdminPetsController,
  ],
  exports: [ClientRecordsApplicationModule],
})
export class ClientPatientRecordsModule {}
