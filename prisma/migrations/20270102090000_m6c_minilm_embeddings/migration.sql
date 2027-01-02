-- M6c: align the AI knowledge base with the 384-dimensional
-- sentence-transformers/all-MiniLM-L6-v2 embedding model and track which model
-- produced each vector. Vectors are derived data: content is untouched, but
-- every active document must be reindexed after this migration.

DROP INDEX IF EXISTS ai_kb.ix_chunks_embedding_ivfflat;

ALTER TABLE ai_kb.chunks
    ADD COLUMN IF NOT EXISTS embedding_model TEXT;

-- Old vectors may have come from the 1536-dimensional offline adapter or a
-- different provider. They cannot be compared with MiniLM vectors.
UPDATE ai_kb.chunks
   SET embedding = NULL,
       embedding_model = NULL
 WHERE embedding IS NOT NULL OR embedding_model IS NOT NULL;

ALTER TABLE ai_kb.chunks
    ALTER COLUMN embedding TYPE vector(384) USING NULL::vector(384);

ALTER TABLE ai_kb.chunks
    ADD CONSTRAINT ck_chunks_embedding_model_paired
    CHECK ((embedding IS NULL) = (embedding_model IS NULL));
