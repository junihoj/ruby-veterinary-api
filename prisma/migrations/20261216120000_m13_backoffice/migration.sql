-- M13 back-office administration: clinic content admin, staff invitations,
-- token versioning, owner-local media metadata, hours exceptions, document
-- versions, CMS article images. Additive except the approved drop of the
-- unused publishing.media_assets table.

-- ---------------------------------------------------------------------------
-- identity: invited staff + token version + invitations
-- ---------------------------------------------------------------------------

ALTER TABLE "identity"."users"
  ALTER COLUMN "password_hash" DROP NOT NULL;

ALTER TABLE "identity"."users"
  ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "identity"."staff_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "jti" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "used_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_invitations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_staff_invitations_token"
  ON "identity"."staff_invitations" ("token_hash");
CREATE UNIQUE INDEX "uq_staff_invitations_jti"
  ON "identity"."staff_invitations" ("jti");
CREATE INDEX "ix_staff_invitations_user"
  ON "identity"."staff_invitations" ("user_id", "expires_at");

ALTER TABLE "identity"."staff_invitations"
  ADD CONSTRAINT "staff_invitations_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- content: contact fields + owner-local images + hour exceptions + documents
-- ---------------------------------------------------------------------------

ALTER TABLE "content"."clinics"
  ADD COLUMN "email" TEXT,
  ADD COLUMN "map_url" TEXT,
  ADD COLUMN "social_links_json" JSONB;

ALTER TABLE "content"."services"
  ADD COLUMN "image_object_key" TEXT,
  ADD COLUMN "image_mime_type" TEXT,
  ADD COLUMN "image_byte_size" INTEGER,
  ADD COLUMN "image_width_px" INTEGER,
  ADD COLUMN "image_height_px" INTEGER,
  ADD COLUMN "image_checksum" TEXT,
  ADD COLUMN "image_alt_text" TEXT,
  ADD COLUMN "image_decorative" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "image_status" TEXT,
  ADD COLUMN "image_renditions" JSONB,
  ADD COLUMN "image_updated_at" TIMESTAMPTZ,
  ADD COLUMN "deleted_at" TIMESTAMPTZ;

ALTER TABLE "content"."staff_profiles"
  ADD COLUMN "photo_mime_type" TEXT,
  ADD COLUMN "photo_byte_size" INTEGER,
  ADD COLUMN "photo_width_px" INTEGER,
  ADD COLUMN "photo_height_px" INTEGER,
  ADD COLUMN "photo_checksum" TEXT,
  ADD COLUMN "photo_alt_text" TEXT,
  ADD COLUMN "photo_decorative" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "photo_status" TEXT,
  ADD COLUMN "photo_renditions" JSONB,
  ADD COLUMN "photo_updated_at" TIMESTAMPTZ,
  ADD COLUMN "deleted_at" TIMESTAMPTZ;

CREATE TABLE "content"."hour_exceptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clinic_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "opens_at" TIME(6),
    "closes_at" TIME(6),
    "closed" BOOLEAN NOT NULL DEFAULT TRUE,
    "label" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hour_exceptions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_hour_exceptions_clinic_range"
  ON "content"."hour_exceptions" ("clinic_id", "starts_on", "ends_on");

ALTER TABLE "content"."hour_exceptions"
  ADD CONSTRAINT "hour_exceptions_clinic_id_fkey"
  FOREIGN KEY ("clinic_id") REFERENCES "content"."clinics"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing single-date holidays become one-day exceptions.
INSERT INTO "content"."hour_exceptions"
  ("clinic_id", "starts_on", "ends_on", "opens_at", "closes_at", "closed", "label")
SELECT "clinic_id", "holiday_date", "holiday_date", "opens_at", "closes_at", "closed", "label"
  FROM "content"."holiday_hours";

ALTER TABLE "content"."downloadable_documents"
  ADD COLUMN "category" TEXT,
  ADD COLUMN "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMPTZ;

CREATE TABLE "content"."document_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "object_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_document_versions_version"
  ON "content"."document_versions" ("document_id", "version");

ALTER TABLE "content"."document_versions"
  ADD CONSTRAINT "document_versions_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "content"."downloadable_documents"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- publishing: owner-local article images; drop unused media_assets
-- ---------------------------------------------------------------------------

CREATE TABLE "publishing"."article_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "article_id" UUID NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'inline',
    "object_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width_px" INTEGER,
    "height_px" INTEGER,
    "checksum" TEXT,
    "alt_text" TEXT,
    "caption" TEXT,
    "decorative" BOOLEAN NOT NULL DEFAULT FALSE,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "renditions" JSONB,
    "uploaded_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "article_images_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_article_images_article"
  ON "publishing"."article_images" ("article_id", "sort_order");

CREATE UNIQUE INDEX "uq_article_images_cover"
  ON "publishing"."article_images" ("article_id")
  WHERE "role" = 'cover' AND "deleted_at" IS NULL;

ALTER TABLE "publishing"."article_images"
  ADD CONSTRAINT "article_images_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "publishing"."articles"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Register existing cover keys as cover rows (alt intentionally null until
-- staff edit them; publish will surface the blocker).
INSERT INTO "publishing"."article_images"
  ("article_id", "role", "object_key", "mime_type", "byte_size", "status")
SELECT "id", 'cover', "cover_object_key", 'image/jpeg', 0, 'ready'
  FROM "publishing"."articles"
 WHERE "cover_object_key" IS NOT NULL;

-- The table is unused by code and seed; drop after the reference check.
DROP TABLE IF EXISTS "publishing"."media_assets";

-- ---------------------------------------------------------------------------
-- commerce: product media status/checksum/decorative/renditions
-- ---------------------------------------------------------------------------

ALTER TABLE "commerce"."product_media"
  ALTER COLUMN "alt_text" DROP NOT NULL,
  ADD COLUMN "caption" TEXT,
  ADD COLUMN "decorative" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ready',
  ADD COLUMN "checksum" TEXT,
  ADD COLUMN "renditions" JSONB,
  ADD COLUMN "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
