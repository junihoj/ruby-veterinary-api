import { Injectable } from '@nestjs/common';
import { HandoffRepository } from '../../infrastructure/repositories/handoff.repository';
import {
  CareMessagingFacadePort,
  type HandoffCounts,
} from './care-messaging-facade-port';

/**
 * Concrete facade for the CareMessaging context (§3). Body is delegation only -
 * no business logic. Methods are added alongside their handlers.
 */
@Injectable()
export class CareMessagingFacade extends CareMessagingFacadePort {
  constructor(private readonly handoffs: HandoffRepository) {
    super();
  }

  getHandoffCounts(): Promise<HandoffCounts> {
    return this.handoffs.countOpen();
  }
}
