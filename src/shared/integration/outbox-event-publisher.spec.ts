import type { PrismaService } from '../../prisma/prisma.service';
import type { MetricsService } from '../observability/metrics.service';
import type { OutboxTransaction } from './integration-event-publisher';
import { IntegrationEvent } from './integration-event';
import { OutboxEventPublisher } from './outbox-event-publisher';

class TestEvent extends IntegrationEvent<{ id: string }> {
  readonly eventName = 'TestEvent';
}

describe('OutboxEventPublisher', () => {
  function build() {
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      outboxEvent: { createMany },
    } as unknown as PrismaService;
    const metrics = {
      increment: jest.fn(),
    } as unknown as MetricsService;
    return {
      publisher: new OutboxEventPublisher(prisma, metrics),
      createMany,
    };
  }

  it('writes through the caller transaction, never the base client', async () => {
    const { publisher, createMany } = build();
    const txCreateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      outboxEvent: { createMany: txCreateMany },
    } as unknown as OutboxTransaction;

    await publisher.publish(new TestEvent({ id: 'row-1' }), tx);

    expect(txCreateMany).toHaveBeenCalledTimes(1);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('surfaces a transaction failure so the business write rolls back', async () => {
    const { publisher, createMany } = build();
    const tx = {
      outboxEvent: {
        createMany: jest.fn().mockRejectedValue(new Error('insert failed')),
      },
    } as unknown as OutboxTransaction;

    await expect(
      publisher.publish(new TestEvent({ id: 'row-1' }), tx),
    ).rejects.toThrow('insert failed');
    expect(createMany).not.toHaveBeenCalled();
  });
});
