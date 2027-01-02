import 'dotenv/config';
import { Pool } from 'pg';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
} from '../prisma/seed-credentials';
import {
  EMBEDDING_DIMENSIONS,
  embeddingModelId,
} from '../src/modules/ai-assistant/application/ports/embedding-port';

/**
 * Rebuilds chunks and embeddings for every active AI knowledge-base document
 * through the admin API, then waits for the ingestion worker and verifies the
 * stored vectors. Document content is left untouched.
 *
 * Usage:
 *   pnpm ai:reindex
 *
 * Env:
 *   API_BASE_URL             default http://localhost:3000/api/v1
 *   AI_SEED_EMAIL            default the seeded practice_manager
 *   AI_SEED_PASSWORD         default the seeded dev password
 *   AI_KB_DATABASE_URL       required for job/vector verification
 *   AI_REINDEX_TIMEOUT_MS    default 120000
 */

interface ActiveDocument {
  id: string;
  title: string;
  chunkCount: number;
}

interface DocumentPage {
  items: ActiveDocument[];
  cursor: string | null;
  hasMore: boolean;
}

async function main(): Promise<void> {
  const apiBaseUrl = (
    process.env.API_BASE_URL ?? 'http://localhost:3000/api/v1'
  ).replace(/\/+$/, '');
  const databaseUrl = process.env.AI_KB_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'AI_KB_DATABASE_URL is required to verify embedding completion.',
    );
  }
  const email = process.env.AI_SEED_EMAIL ?? CATALOG_MANAGER_EMAIL;
  const password = process.env.AI_SEED_PASSWORD ?? CATALOG_MANAGER_PASSWORD;
  const timeoutMs = Number(process.env.AI_REINDEX_TIMEOUT_MS ?? 120_000);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('AI_REINDEX_TIMEOUT_MS must be a positive number.');
  }

  const provider =
    process.env.LLM_EMBEDDING_PROVIDER === 'offline'
      ? 'offline'
      : process.env.LLM_EMBEDDING_PROVIDER === 'tei'
        ? 'tei'
        : 'huggingface';
  const model =
    process.env.LLM_EMBEDDING_MODEL ?? 'sentence-transformers/all-MiniLM-L6-v2';
  const expectedModelId = embeddingModelId(provider, model);

  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  try {
    const login = await request<{ tokens: { accessToken: string } }>(
      `${apiBaseUrl}/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      },
    );
    const headers = { Authorization: `Bearer ${login.tokens.accessToken}` };

    const documents = await listActiveDocuments(apiBaseUrl, headers);
    if (documents.length === 0) {
      throw new Error('No active AI documents were found to reindex.');
    }

    const started = await pool.query<{ now: Date }>('SELECT now() AS now');
    const startedAt = started.rows[0].now;
    console.log(
      `Reindexing ${documents.length} active document(s) with ${expectedModelId}...`,
    );

    for (const document of documents) {
      await request(`${apiBaseUrl}/admin/ai/documents/${document.id}/reindex`, {
        method: 'POST',
        headers,
      });
      console.log(`  queued: ${document.title} (${document.id})`);
    }

    await waitForJobs(
      pool,
      documents.map((document) => document.id),
      startedAt,
      timeoutMs,
    );

    const failed = await pool.query<{
      title: string;
      error: string | null;
    }>(
      `SELECT d.title, j.error
         FROM ai_kb.ingestion_jobs j
         JOIN ai_kb.documents d ON d.id = j.document_id
        WHERE j.created_at >= $1
          AND d.status = 'active'
          AND j.status = 'failed'
        ORDER BY j.created_at DESC`,
      [startedAt],
    );
    if (failed.rows.length > 0) {
      const details = failed.rows
        .map((row) => `${row.title}: ${row.error ?? 'unknown error'}`)
        .join('; ');
      throw new Error(`Ingestion job(s) failed: ${details}`);
    }

    const vectors = await pool.query<{
      chunks: number;
      incomplete: number;
    }>(
      `SELECT COUNT(*)::int AS chunks,
              COUNT(*) FILTER (
                WHERE c.embedding IS NULL
                   OR c.embedding_model IS DISTINCT FROM $1
                   OR vector_dims(c.embedding) <> $2
              )::int AS incomplete
         FROM ai_kb.chunks c
         JOIN ai_kb.documents d ON d.id = c.document_id
        WHERE d.status = 'active'`,
      [expectedModelId, EMBEDDING_DIMENSIONS],
    );
    const { chunks, incomplete } = vectors.rows[0];
    if (chunks === 0 || incomplete > 0) {
      throw new Error(
        `Vector verification failed: ${incomplete} of ${chunks} active chunk(s) are not embedded with ${expectedModelId}.`,
      );
    }

    console.log(
      `Done. ${chunks} active chunk(s) verified with ${EMBEDDING_DIMENSIONS}-dimensional ${expectedModelId}.`,
    );
  } finally {
    await pool.end();
  }
}

async function listActiveDocuments(
  apiBaseUrl: string,
  headers: Record<string, string>,
): Promise<ActiveDocument[]> {
  const documents: ActiveDocument[] = [];
  let cursor: string | null = null;

  do {
    const query = new URLSearchParams({ status: 'active', limit: '100' });
    if (cursor) query.set('cursor', cursor);
    const page = await request<DocumentPage>(
      `${apiBaseUrl}/admin/ai/documents?${query.toString()}`,
      { headers },
    );
    documents.push(...page.items);
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);

  return documents;
}

async function waitForJobs(
  pool: Pool,
  documentIds: string[],
  startedAt: Date,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const result = await pool.query<{
      total: number;
      pending: number;
    }>(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (
                WHERE status IN ('queued', 'running')
              )::int AS pending
         FROM ai_kb.ingestion_jobs
        WHERE document_id = ANY($1::uuid[])
          AND created_at >= $2`,
      [documentIds, startedAt],
    );

    const { total, pending } = result.rows[0];
    if (total >= documentIds.length && pending === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ingestion jobs. Check the API worker (AI_INGESTION_TICK_MS).`,
  );
}

async function request<T = unknown>(
  url: string,
  init: RequestInit,
): Promise<T> {
  const response = await fetch(url, init);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `${init.method ?? 'GET'} ${url} -> ${response.status}: ${text}`,
    );
  }
  const parsed = (text ? JSON.parse(text) : undefined) as
    { data?: T } | T | undefined;
  if (parsed && typeof parsed === 'object' && 'data' in parsed) {
    return (parsed as { data: T }).data;
  }
  return parsed as T;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
