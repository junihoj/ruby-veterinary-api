import type { AppConfig } from '../../../../config/config.types';
import { EMBEDDING_DIMENSIONS } from '../../application/ports/embedding-port';
import { HuggingFaceEmbeddingAdapter } from './huggingface-embedding.adapter';

function adapter(
  overrides: Partial<AppConfig['ai']> = {},
): HuggingFaceEmbeddingAdapter {
  return new HuggingFaceEmbeddingAdapter({
    ai: {
      embeddingProvider: 'huggingface',
      embeddingBaseUrl: 'https://router.huggingface.co/v1',
      embeddingModel: 'sentence-transformers/all-MiniLM-L6-v2',
      embeddingModelApiKey: 'hf_test_secret',
      llmTimeoutMs: 1000,
      ...overrides,
    },
  } as AppConfig);
}

function vector(): number[] {
  return new Array<number>(EMBEDDING_DIMENSIONS).fill(0.1);
}

describe('HuggingFaceEmbeddingAdapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('calls the configured /embeddings endpoint and returns validated vectors', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { index: 1, embedding: vector() },
            { index: 0, embedding: vector() },
          ],
          usage: { total_tokens: 12 },
        }),
        { status: 200 },
      ),
    );

    const result = await adapter().embed(['first', 'second']);

    expect(result.vectors).toHaveLength(2);
    expect(result.vectors[0]).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(result.tokens).toBe(12);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://router.huggingface.co/v1/embeddings');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer hf_test_secret',
      'Content-Type': 'application/json',
    });
    expect(typeof init?.body).toBe('string');
    expect(JSON.parse(init?.body as string)).toEqual({
      model: 'sentence-transformers/all-MiniLM-L6-v2',
      input: ['first', 'second'],
    });
  });

  it('calls local TEI without forwarding the hosted Hugging Face token', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ data: [{ index: 0, embedding: vector() }] }),
          { status: 200 },
        ),
      );
    const client = adapter({
      embeddingProvider: 'tei',
      embeddingBaseUrl: 'http://localhost:8080/v1',
    });

    await expect(client.embed(['text'])).resolves.toMatchObject({
      vectors: [expect.any(Array)],
    });
    expect(client.modelId).toBe('sentence-transformers/all-MiniLM-L6-v2');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:8080/v1/embeddings');
    expect(init?.headers).not.toHaveProperty('Authorization');
  });

  it('rejects a vector with a different dimension without retrying', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ index: 0, embedding: [0.1, 0.2] }] }),
          { status: 200 },
        ),
      );

    await expect(adapter().embed(['text'])).rejects.toThrow(
      'Embedding dimension mismatch: expected 384, received 2.',
    );
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('reports HTTP failures without retrying a 404', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('Cannot POST /embeddings', { status: 404 }),
      );

    await expect(adapter().embed(['text'])).rejects.toThrow(
      'Embedding provider request failed (404): Cannot POST /embeddings',
    );
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('retries a transient provider failure once', async () => {
    jest.useFakeTimers();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ index: 0, embedding: vector() }] }),
          { status: 200 },
        ),
      );

    const pending = adapter().embed(['text']);
    await jest.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toMatchObject({
      vectors: [expect.any(Array)],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
