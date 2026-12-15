-- M14 publishing completion and identity extras: slug history, account
-- tokens, data export requests, and deletion requests. Additive only.

-- ---------------------------------------------------------------------------
-- publishing: article slug history
-- ---------------------------------------------------------------------------

CREATE TABLE "publishing"."article_slug_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "article_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_slug_history_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_article_slug_history_slug"
  ON "publishing"."article_slug_history" ("slug");
CREATE INDEX "ix_article_slug_history_article"
  ON "publishing"."article_slug_history" ("article_id");

ALTER TABLE "publishing"."article_slug_history"
  ADD CONSTRAINT "article_slug_history_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "publishing"."articles"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- identity: password reset + email verification tokens
-- ---------------------------------------------------------------------------

CREATE TABLE "identity"."password_reset_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "jti" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_password_reset_tokens_hash"
  ON "identity"."password_reset_tokens" ("token_hash");
CREATE UNIQUE INDEX "uq_password_reset_tokens_jti"
  ON "identity"."password_reset_tokens" ("jti");
CREATE INDEX "ix_password_reset_tokens_user"
  ON "identity"."password_reset_tokens" ("user_id", "expires_at");

ALTER TABLE "identity"."password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "identity"."email_verification_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "jti" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_email_verification_tokens_hash"
  ON "identity"."email_verification_tokens" ("token_hash");
CREATE UNIQUE INDEX "uq_email_verification_tokens_jti"
  ON "identity"."email_verification_tokens" ("jti");
CREATE INDEX "ix_email_verification_tokens_user"
  ON "identity"."email_verification_tokens" ("user_id", "expires_at");

ALTER TABLE "identity"."email_verification_tokens"
  ADD CONSTRAINT "email_verification_tokens_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- identity: data export + deletion requests
-- ---------------------------------------------------------------------------

CREATE TABLE "identity"."data_export_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "object_key" TEXT,
    "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ,
    "error" TEXT,

    CONSTRAINT "data_export_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_data_export_requests_user"
  ON "identity"."data_export_requests" ("user_id", "requested_at" DESC);

ALTER TABLE "identity"."data_export_requests"
  ADD CONSTRAINT "data_export_requests_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "identity"."deletion_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ,

    CONSTRAINT "deletion_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_deletion_requests_user"
  ON "identity"."deletion_requests" ("user_id");

ALTER TABLE "identity"."deletion_requests"
  ADD CONSTRAINT "deletion_requests_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Backfill: existing active accounts are grandfathered as verified so they are
-- not locked out of gated Rx checkout / subscription flows.
-- ---------------------------------------------------------------------------

UPDATE "identity"."users"
SET "email_verified_at" = COALESCE("created_at", now())
WHERE "email_verified_at" IS NULL
  AND "status" = 'active';
