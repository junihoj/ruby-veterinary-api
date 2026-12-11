import { IntegrationEvent } from './integration-event';

export interface OutboxEventDeadPayload {
  /** The original outbox event that exhausted its retries. */
  eventId: string;
  eventName: string;
  attempts: number;
  /** Truncated last error; never a message body or credential. */
  lastError: string;
  deadAt: string;
}

/** Dispatcher moved an event to `dead`; Operations raises `outbox_dead`. */
export class OutboxEventDead extends IntegrationEvent<OutboxEventDeadPayload> {
  readonly eventName = 'OutboxEventDead';
}
