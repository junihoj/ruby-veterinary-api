import type { PrismaService } from '../../prisma/prisma.service';
import { EventConsumptionService } from './event-consumption.service';

describe('EventConsumptionService', () => {
  function build(existing: { id: string } | null) {
    const findUnique = jest.fn().mockResolvedValue(existing);
    const create = jest.fn().mockResolvedValue({ id: 'consumption-1' });
    const prisma = {
      eventConsumption: { findUnique, create },
    } as unknown as PrismaService;
    return {
      service: new EventConsumptionService(prisma),
      create,
    };
  }

  it('skips a consumer that already recorded the event', async () => {
    const { service, create } = build({ id: 'existing' });
    const handler = jest.fn();

    const result = await service.once('event-1', 'ConsumerA', handler);

    expect(result).toEqual({ skipped: true });
    expect(handler).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('runs the handler once and records the consumer', async () => {
    const { service, create } = build(null);
    const handler = jest.fn().mockResolvedValue(undefined);

    const result = await service.once('event-1', 'ConsumerA', handler);

    expect(result).toEqual({ skipped: false });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: { eventId: 'event-1', consumer: 'ConsumerA' },
    });
  });

  it('does not record a consumer when the handler fails', async () => {
    const { service, create } = build(null);
    const handler = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(service.once('event-1', 'ConsumerA', handler)).rejects.toThrow(
      'boom',
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('treats a concurrent duplicate consumption as success', async () => {
    const { service, create } = build(null);
    create.mockRejectedValue(
      Object.assign(new Error('unique'), { code: 'P2002' }),
    );

    await expect(
      service.once('event-1', 'ConsumerA', jest.fn()),
    ).resolves.toEqual({ skipped: false });
  });
});
