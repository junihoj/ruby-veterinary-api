/** pgvector column width for `ai_kb.chunks.embedding`. */
export const EMBEDDING_DIMENSIONS = 384;

export const OFFLINE_EMBEDDING_MODEL_ID = 'offline:hashed-bow-v1';

export type EmbeddingProvider = 'huggingface' | 'tei' | 'offline';

/**
 * Stable identity stored alongside each vector so models cannot be mixed.
 * Hosted Hugging Face and local TEI with the same model weights produce the
 * same vectors, so both use the model id rather than the endpoint/provider.
 */
export function embeddingModelId(
  provider: EmbeddingProvider,
  model: string,
): string {
  return provider === 'offline' ? OFFLINE_EMBEDDING_MODEL_ID : model;
}

/** Embedding abstraction (ADR-0017). Returns one 384-dim vector per input
 * text plus the total token count reported by the provider. */
export interface EmbeddingBatch {
  vectors: number[][];
  tokens: number;
}

export abstract class EmbeddingPort {
  abstract readonly modelId: string;

  abstract embed(texts: string[]): Promise<EmbeddingBatch>;

  /**
   * The offline lexical adapter produces scores that are not comparable to
   * provider embeddings, so retrieval reranks its candidates by content-term
   * coverage and applies a different threshold. Production adapters keep the
   * configured cosine threshold. Its vectors also carry a distinct modelId, so
   * retrieval never mixes the two.
   */
  readonly lexicalFallback: boolean = false;
}
