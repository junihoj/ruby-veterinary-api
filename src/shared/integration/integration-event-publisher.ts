import type { Prisma } from '../../generated/prisma/client';
import { IntegrationEvent } from './integration-event';

export type OutboxTransaction = Prisma.TransactionClient;

/**
 * Outbound port for publishing cross-context integration events (§6.2, §7).
 *
 * M8: callers pass the transaction client that wrote the aggregate so the
 * outbox row commits atomically. Passing no transaction is allowed for
 * read-only tests and one-off tooling, but production write handlers must
 * supply one.
 */
export abstract class IntegrationEventPublisher {
  abstract publish(
    event: IntegrationEvent<unknown>,
    tx?: OutboxTransaction,
  ): Promise<void>;

  abstract publishAll(
    events: IntegrationEvent<unknown>[],
    tx?: OutboxTransaction,
  ): Promise<void>;
}
