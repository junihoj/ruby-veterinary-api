import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { IdentityModule } from '../identity/identity.module';
import { ClientPatientRecordsFacade } from './application/facades/client-patient-records-facade';
import { ClientRecordsFacadePort } from './application/facades/client-records-facade-port';
import { ClientRecordsAccountDeletionHandler } from './application/handlers/account-deletion.handler';
import { CreateClientHandler } from './application/handlers/create-client.handler';
import { CreateMedicalHistoryRecordHandler } from './application/handlers/create-medical-history-record.handler';
import { CreatePetHandler } from './application/handlers/create-pet.handler';
import { FileIntakeHandler } from './application/handlers/file-intake.handler';
import { GetClientHandler } from './application/handlers/get-client.handler';
import { GetPetHandler } from './application/handlers/get-pet.handler';
import { ListClientPetsHandler } from './application/handlers/list-client-pets.handler';
import { ListClientsHandler } from './application/handlers/list-clients.handler';
import { ListMedicalHistoryHandler } from './application/handlers/list-medical-history.handler';
import { ListMyPetsHandler } from './application/handlers/list-my-pets.handler';
import { ListPrimaryVeterinariansHandler } from './application/handlers/list-primary-veterinarians.handler';
import { SetPrimaryVeterinarianHandler } from './application/handlers/set-primary-veterinarian.handler';
import { UpdateClientHandler } from './application/handlers/update-client.handler';
import { UpdatePetHandler } from './application/handlers/update-pet.handler';
import { ClientRepository } from './infrastructure/repositories/client.repository';
import { PetRepository } from './infrastructure/repositories/pet.repository';
import { ClientAccountDataRepository } from './infrastructure/repositories/account-data.repository';

const HANDLERS = [
  ClientRecordsAccountDeletionHandler,
  CreateClientHandler,
  CreateMedicalHistoryRecordHandler,
  CreatePetHandler,
  FileIntakeHandler,
  GetClientHandler,
  GetPetHandler,
  ListClientPetsHandler,
  ListClientsHandler,
  ListMedicalHistoryHandler,
  ListMyPetsHandler,
  ListPrimaryVeterinariansHandler,
  SetPrimaryVeterinarianHandler,
  UpdateClientHandler,
  UpdatePetHandler,
];

/**
 * Application providers for the Client & Patient Records context. Kept apart
 * from the HTTP module so consuming contexts (Care, Notifications) can depend
 * on the facade without importing its controllers. Controller registration
 * order matters: `/admin/clients/:id` must be mounted after Care's static
 * `/admin/clients/intake` route.
 */
@Module({
  imports: [CqrsModule, IdentityModule],
  providers: [
    ClientRepository,
    PetRepository,
    ClientAccountDataRepository,
    ...HANDLERS,
    ClientPatientRecordsFacade,
    {
      provide: ClientRecordsFacadePort,
      useExisting: ClientPatientRecordsFacade,
    },
  ],
  exports: [ClientRecordsFacadePort],
})
export class ClientRecordsApplicationModule {}
