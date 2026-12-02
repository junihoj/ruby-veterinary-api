import { randomUUID } from 'node:crypto';

export interface IntegrationEventMetadata {
  eventId?: string;
  occurredAt?: Date;
  aggregateType?: string;
  aggregateId?: string;
}

/**
 * Base for cross-context integration events (§7). Past-tense, immutable, with
 * a stable `eventName` matching one entry in `domain-events.md`. Events carry
 * ids and snapshots, never a database row from another schema.
 *
 * M8: events are persisted by the transactional outbox. The dispatcher
 * reconstructs the concrete class from the stored event name and preserves the
 * original eventId/occurredAt so consumers can dedupe safely.
 */
export abstract class IntegrationEvent<TPayload = unknown> {
  abstract readonly eventName: string;

  readonly eventId: string;
  readonly occurredAt: Date;
  readonly aggregateType?: string;
  readonly aggregateId?: string;

  constructor(
    readonly payload: TPayload,
    metadata: IntegrationEventMetadata = {},
  ) {
    this.eventId = metadata.eventId ?? randomUUID();
    this.occurredAt = metadata.occurredAt ?? new Date();
    if (metadata.aggregateType) this.aggregateType = metadata.aggregateType;
    if (metadata.aggregateId) this.aggregateId = metadata.aggregateId;
  }
}
