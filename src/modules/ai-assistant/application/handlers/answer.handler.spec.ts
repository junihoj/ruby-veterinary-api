import type { AppConfig } from '../../../../config/config.types';
import type { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import type { MetricsService } from '../../../../shared/observability/metrics.service';
import type { EmbeddingPort } from '../ports/embedding-port';
import type { LlmPort } from '../ports/llm-port';
import type { PgvectorRetriever } from '../../infrastructure/retrieval/pgvector-retriever';
import { AnswerHandler } from './answer.handler';

const config = {
  clinic: { phone: '+234000', contactUrl: 'https://clinic.example' },
  ai: { ragTopK: 5, ragMinScore: 0.35, llmTimeoutMs: 1000 },
} as AppConfig;

describe('AnswerHandler M15 provider failure', () => {
  it('returns a fixed safe reply, offers handoff, charges no tokens and emits an alert event', async () => {
    const embeddings = {
      embed: jest.fn().mockRejectedValue(new Error('timeout')),
      lexicalFallback: false,
    } as unknown as EmbeddingPort;
    const llm = { complete: jest.fn() } as unknown as LlmPort;
    const retriever = { retrieve: jest.fn() } as unknown as PgvectorRetriever;
    const increment = jest.fn();
    const publish = jest.fn().mockResolvedValue(undefined);
    const metrics = { increment } as unknown as MetricsService;
    const events = { publish } as unknown as IntegrationEventPublisher;
    const handler = new AnswerHandler(
      embeddings,
      llm,
      retriever,
      config,
      metrics,
      events,
    );
    const result = await handler.execute({ question: 'What are your hours?' });
    expect(result.providerUnavailable).toBe(true);
    expect(result.offerHandoff).toBe(true);
    expect(result.text).toContain('team member will follow up');
    expect(result.text).toContain('+234000');
    expect(result.promptTokens + result.completionTokens).toBe(0);
    expect(increment).toHaveBeenCalledWith('ai_provider_failures_total');
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('does not label weak retrieval as a provider outage', async () => {
    const embeddings = {
      embed: jest.fn().mockResolvedValue({ vectors: [[0.1]] }),
      lexicalFallback: true,
    } as unknown as EmbeddingPort;
    const llm = { complete: jest.fn() } as unknown as LlmPort;
    const retriever = {
      retrieve: jest.fn().mockResolvedValue([]),
    } as unknown as PgvectorRetriever;
    const handler = new AnswerHandler(embeddings, llm, retriever, config);
    const result = await handler.execute({ question: 'Unknown topic?' });
    expect(result.providerUnavailable).toBeUndefined();
    expect(result.offerHandoff).toBeUndefined();
  });
});
