import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface ConsumptionResult {
  skipped: boolean;
}

/**
 * Durable per-consumer idempotency (operations.event_consumptions).
 *
 * The handler runs first and the row is inserted only after it succeeds. A
 * retry after a crash therefore re-runs a possibly-partial handler, so handlers
 * must still be written to be idempotent at the database level; this guard
 * prevents duplicate side effects after a successful delivery.
 */
@Injectable()
export class EventConsumptionService {
  constructor(private readonly prisma: PrismaService) {}

  async once(
    eventId: string,
    consumer: string,
    handler: () => Promise<void> | void,
  ): Promise<ConsumptionResult> {
    const existing = await this.prisma.eventConsumption.findUnique({
      where: { eventId_consumer: { eventId, consumer } },
      select: { id: true },
    });
    if (existing) return { skipped: true };

    await handler();

    try {
      await this.prisma.eventConsumption.create({
        data: { eventId, consumer },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    return { skipped: false };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2002'
  );
}
