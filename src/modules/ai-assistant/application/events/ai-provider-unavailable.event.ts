import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface AiProviderUnavailablePayload {
  hourBucket: string;
  reason: string;
}

/** AI embedding/LLM/retrieval provider failed; alert is deduped per hour. */
export class AiProviderUnavailable extends IntegrationEvent<AiProviderUnavailablePayload> {
  readonly eventName = 'AiProviderUnavailable';
}
