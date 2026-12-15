import { Injectable } from '@nestjs/common';
import { HandoffRepository } from '../../infrastructure/repositories/handoff.repository';
import {
  CareMessagingExportData,
  CareMessagingFacadePort,
  type HandoffCounts,
} from './care-messaging-facade-port';
import { CareMessagingAccountDataRepository } from '../../infrastructure/repositories/account-data.repository';

/**
 * Concrete facade for the CareMessaging context (§3). Body is delegation only -
 * no business logic. Methods are added alongside their handlers.
 */
@Injectable()
export class CareMessagingFacade extends CareMessagingFacadePort {
  constructor(
    private readonly handoffs: HandoffRepository,
    private readonly accountData: CareMessagingAccountDataRepository,
  ) {
    super();
  }

  getHandoffCounts(): Promise<HandoffCounts> {
    return this.handoffs.countOpen();
  }

  exportCareMessagingData(userId: string): Promise<CareMessagingExportData> {
    return this.accountData.exportByUserId(userId);
  }

  async applyAccountDeletion(userId: string): Promise<void> {
    await this.accountData.deleteForUser(userId);
  }
}
