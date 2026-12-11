import { HttpException } from '@nestjs/common';
import { AlertService } from './alert.service';
import { escalateSeverity } from './alert.types';
import type { AlertRepository } from '../infrastructure/repositories/alert.repository';

type Row = Awaited<ReturnType<AlertRepository['findById']>>;

function row(overrides: Partial<NonNullable<Row>> = {}): NonNullable<Row> {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    type: 'form_appointment_request',
    severity: 'info',
    status: 'open',
    title: 'Appointment request',
    summary: 'New request',
    sourceType: 'appointment_request',
    sourceId: '22222222-2222-4222-8222-222222222222',
    dedupeKey: 'form:appointment_request:22222222-2222-4222-8222-222222222222',
    payload: null,
    repeatCount: 0,
    firstSeenAt: new Date('2026-01-01T00:00:00Z'),
    lastSeenAt: new Date('2026-01-01T00:00:00Z'),
    createdAt: new Date('2026-01-01T00:00:00Z'),
    acknowledgedBy: null,
    acknowledgedAt: null,
    resolvedBy: null,
    resolvedAt: null,
    ...overrides,
  };
}

function makeService() {
  const prisma = {
    $transaction: jest.fn(async (cb: (tx: object) => Promise<unknown>) =>
      cb({}),
    ),
  };
  const repo = {
    findOpenByDedupeKey: jest.fn(),
    create: jest.fn(),
    repeat: jest.fn(),
    findById: jest.fn(),
    markAcknowledged: jest.fn(),
    markResolved: jest.fn(),
    countsBySeverity: jest.fn(),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };

  const service = new AlertService(
    prisma as never,
    repo as unknown as AlertRepository,
    events as never,
  );
  return { service, repo, events };
}

const input = {
  type: 'form_appointment_request' as const,
  severity: 'info' as const,
  title: 'Appointment request',
  summary: 'New request',
  sourceType: 'appointment_request',
  sourceId: '22222222-2222-4222-8222-222222222222',
  dedupeKey: 'form:appointment_request:22222222-2222-4222-8222-222222222222',
};

describe('AlertService', () => {
  it('creates one row and emits AlertRaised on the first raise', async () => {
    const { service, repo, events } = makeService();
    const created = row();
    repo.findOpenByDedupeKey.mockResolvedValue(null);
    repo.create.mockResolvedValue(created);

    const result = await service.raise(input);

    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(result.repeated).toBe(false);
    expect(result.alert.id).toMatch(/^alr_/);
    expect(events.publish).toHaveBeenCalledTimes(1);
  });

  it('repeats the open row instead of creating a second one', async () => {
    const { service, repo, events } = makeService();
    const existing = row({ repeatCount: 1 });
    repo.findOpenByDedupeKey.mockResolvedValue(existing);
    repo.repeat.mockResolvedValue(row({ repeatCount: 2 }));

    const result = await service.raise(input);

    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.repeat).toHaveBeenCalledTimes(1);
    expect(result.repeated).toBe(true);
    // Repeats do not emit a second AlertRaised.
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('opens a fresh alert after the previous one was resolved', async () => {
    const { service, repo } = makeService();
    repo.findOpenByDedupeKey.mockResolvedValue(null); // partial index no longer covers
    repo.create.mockResolvedValue(row({ status: 'open' }));

    const result = await service.raise(input);
    expect(result.repeated).toBe(false);
    expect(repo.create).toHaveBeenCalledTimes(1);
  });

  it('acknowledges an open alert once and is idempotent', async () => {
    const { service, repo } = makeService();
    repo.findById
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: 'acknowledged' }));
    repo.markAcknowledged.mockResolvedValue(true);

    const result = await service.acknowledge(
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
    );
    expect(result.status).toBe('acknowledged');
  });

  it('rejects acknowledging a resolved alert with a conflict', async () => {
    const { service, repo } = makeService();
    repo.findById.mockResolvedValue(row({ status: 'resolved' }));

    await expect(
      service.acknowledge(
        '11111111-1111-4111-8111-111111111111',
        '33333333-3333-4333-8333-333333333333',
      ),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('resolves idempotently', async () => {
    const { service, repo } = makeService();
    repo.findById.mockResolvedValue(row({ status: 'resolved' }));

    const result = await service.resolve(
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
    );
    expect(result.status).toBe('resolved');
    expect(repo.markResolved).not.toHaveBeenCalled();
  });

  it('escalates severity upward only', () => {
    expect(escalateSeverity('info', 'critical')).toBe('critical');
    expect(escalateSeverity('warning', 'info')).toBe('warning');
    expect(escalateSeverity('critical', 'warning')).toBe('critical');
  });
});
