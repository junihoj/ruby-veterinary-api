import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import {
  EMBEDDING_DIMENSIONS,
  EmbeddingBatch,
  EmbeddingPort,
  embeddingModelId,
} from '../../application/ports/embedding-port';
import { estimateTokens } from './token-estimate';

const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 200;

interface EmbeddingApiResponse {
  data?: unknown;
  usage?: { total_tokens?: unknown };
}

interface EmbeddingDataItem {
  embedding?: unknown;
  index?: unknown;
}

/**
 * Hugging Face Inference Providers embeddings client. Uses the OpenAI-
 * compatible `/embeddings` contract but calls it directly, so endpoint,
 * authentication, timeout and validation are explicit and do not depend on
 * the chat provider's OpenAI SDK configuration.
 */
@Injectable()
export class HuggingFaceEmbeddingAdapter extends EmbeddingPort {
  readonly modelId: string;
  private readonly endpoint: string;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
    this.modelId = embeddingModelId(
      config.ai.embeddingProvider,
      config.ai.embeddingModel,
    );
    this.endpoint = `${config.ai.embeddingBaseUrl.replace(/\/+$/, '')}/embeddings`;
  }

  async embed(texts: string[]): Promise<EmbeddingBatch> {
    if (texts.length === 0) return { vectors: [], tokens: 0 };

    const apiKey =
      this.config.ai.embeddingProvider === 'huggingface'
        ? this.config.ai.embeddingModelApiKey.trim()
        : '';
    if (this.config.ai.embeddingProvider === 'huggingface' && !apiKey) {
      throw new Error('LLM_EMBEDDING_MODEL_API_KEY is not configured.');
    }

    const response = await this.request(apiKey, texts);
    const body = (await response.json()) as EmbeddingApiResponse;
    const raw = body.data;
    if (!Array.isArray(raw) || raw.length !== texts.length) {
      throw new Error(
        `Embedding provider returned ${Array.isArray(raw) ? raw.length : 'no'} vectors for ${texts.length} inputs.`,
      );
    }

    const entries = raw as EmbeddingDataItem[];
    const ordered = entries.every((item) => Number.isInteger(item.index))
      ? [...entries].sort(
          (left, right) => Number(left.index) - Number(right.index),
        )
      : entries;

    const vectors = ordered.map((item, index) => {
      const vector = item.embedding;
      if (!Array.isArray(vector)) {
        throw new Error(
          `Embedding provider returned no vector for input ${index}.`,
        );
      }
      if (vector.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Embedding dimension mismatch: expected ${EMBEDDING_DIMENSIONS}, received ${vector.length}.`,
        );
      }
      if (
        !vector.every(
          (value) => typeof value === 'number' && Number.isFinite(value),
        )
      ) {
        throw new Error(
          `Embedding provider returned a non-numeric value for input ${index}.`,
        );
      }
      return vector as number[];
    });

    const reportedTokens = body.usage?.total_tokens;
    const tokens =
      typeof reportedTokens === 'number' && Number.isFinite(reportedTokens)
        ? reportedTokens
        : texts.reduce((sum, text) => sum + estimateTokens(text), 0);

    return { vectors, tokens };
  }

  private async request(apiKey: string, texts: string[]): Promise<Response> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(this.endpoint, {
          method: 'POST',
          headers: {
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: this.config.ai.embeddingModel,
            input: texts,
          }),
          signal: AbortSignal.timeout(this.config.ai.llmTimeoutMs),
        });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (attempt === MAX_ATTEMPTS) throw lastError;
        await this.sleep(RETRY_BASE_MS * 2 ** (attempt - 1));
        continue;
      }

      if (response.ok) return response;

      const detail = (await response.text()).slice(0, 300).trim();
      lastError = new Error(
        `Embedding provider request failed (${response.status})${detail ? `: ${detail}` : ''}`,
      );
      if (!this.retryable(response.status) || attempt === MAX_ATTEMPTS) {
        throw lastError;
      }
      await this.sleep(RETRY_BASE_MS * 2 ** (attempt - 1));
    }

    throw lastError ?? new Error('Embedding provider request failed.');
  }

  private retryable(status: number): boolean {
    return status === 408 || status === 429 || status >= 500;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
