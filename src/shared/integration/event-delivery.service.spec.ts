import { Logger } from '@nestjs/common';
import type { DiscoveryService } from '@nestjs/core';
import { ChatSessionStarted } from '../../modules/care-messaging/application/events/chat-session-started.event';
import { ChatSessionExpired } from '../../modules/care-messaging/application/events/chat-session-expired.event';
import { EventConsumptionService } from './event-consumption.service';
import { EventDeliveryService } from './event-delivery.service';

function service(): EventDeliveryService {
  const discovery = {
    getProviders: () => [],
  } as unknown as DiscoveryService;
  const consumption = {} as EventConsumptionService;
  return new EventDeliveryService(discovery, consumption);
}

describe('EventDeliveryService without local consumers', () => {
  afterEach(() => jest.restoreAllMocks());

  it('acknowledges intentionally unconsumed chat events without a warning', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const delivery = service();

    await expect(
      delivery.deliver(
        new ChatSessionStarted({
          sessionId: 'session',
          conversationId: 'conversation',
          clientType: 'web',
        }),
      ),
    ).resolves.toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('still warns when an event that should have a handler has none', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await expect(
      service().deliver(
        new ChatSessionExpired({
          sessionId: 'session',
          conversationId: 'conversation',
          wasHandoff: false,
        }),
      ),
    ).resolves.toBe(0);
    expect(warn).toHaveBeenCalledWith(
      'No integration-event handler for ChatSessionExpired',
    );
  });
});
