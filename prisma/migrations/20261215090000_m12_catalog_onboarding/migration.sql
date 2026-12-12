-- M12 catalog onboarding: status workflow, category hierarchy, variant options,
-- stock ledger, product media, grouped quantities, download soft delete,
-- facet activation. Additive only.

-- ---------------------------------------------------------------------------
-- products: catalog status + timestamps
-- ---------------------------------------------------------------------------

ALTER TABLE "commerce"."products"
  ADD COLUMN "catalog_status" TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN "published_at" TIMESTAMPTZ,
  ADD COLUMN "archived_at" TIMESTAMPTZ,
  ADD COLUMN "review_requested_at" TIMESTAMPTZ;

UPDATE "commerce"."products"
   SET "catalog_status" = CASE WHEN "published" THEN 'published' ELSE 'draft' END,
       "published_at" = CASE WHEN "published" THEN "updated_at" ELSE NULL END;

CREATE INDEX "ix_products_catalog_status"
  ON "commerce"."products" ("catalog_status", "updated_at" DESC);

-- ---------------------------------------------------------------------------
-- product_categories: hierarchy
-- ---------------------------------------------------------------------------

ALTER TABLE "commerce"."product_categories"
  ADD COLUMN "parent_id" UUID,
  ADD COLUMN "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "ix_product_categories_parent"
  ON "commerce"."product_categories" ("parent_id", "sort_order");

ALTER TABLE "commerce"."product_categories"
  ADD CONSTRAINT "product_categories_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "commerce"."product_categories"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- variant options
-- ---------------------------------------------------------------------------

CREATE TABLE "commerce"."product_options" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_options_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_product_options_name"
  ON "commerce"."product_options" ("product_id", "name");
CREATE INDEX "ix_product_options_product"
  ON "commerce"."product_options" ("product_id", "position");

ALTER TABLE "commerce"."product_options"
  ADD CONSTRAINT "product_options_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "commerce"."products"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "commerce"."product_option_values" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "option_id" UUID NOT NULL,
    "value" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_option_values_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_product_option_values_value"
  ON "commerce"."product_option_values" ("option_id", "value");

ALTER TABLE "commerce"."product_option_values"
  ADD CONSTRAINT "product_option_values_option_id_fkey"
  FOREIGN KEY ("option_id") REFERENCES "commerce"."product_options"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "commerce"."product_variant_option_values" (
    "variant_id" UUID NOT NULL,
    "option_value_id" UUID NOT NULL,

    CONSTRAINT "product_variant_option_values_pkey"
      PRIMARY KEY ("variant_id", "option_value_id")
);

CREATE INDEX "ix_variant_option_values_value"
  ON "commerce"."product_variant_option_values" ("option_value_id");

ALTER TABLE "commerce"."product_variant_option_values"
  ADD CONSTRAINT "product_variant_option_values_variant_id_fkey"
  FOREIGN KEY ("variant_id") REFERENCES "commerce"."product_variants"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "commerce"."product_variant_option_values"
  ADD CONSTRAINT "product_variant_option_values_option_value_id_fkey"
  FOREIGN KEY ("option_value_id") REFERENCES "commerce"."product_option_values"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "commerce"."product_variants"
  ADD COLUMN "option_signature" TEXT;

CREATE UNIQUE INDEX "uq_product_variants_option_signature"
  ON "commerce"."product_variants" ("product_id", "option_signature")
  WHERE "option_signature" IS NOT NULL;

-- ---------------------------------------------------------------------------
-- stock ledger
-- ---------------------------------------------------------------------------

CREATE TABLE "commerce"."stock_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "variant_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "resulting_quantity" INTEGER NOT NULL,
    "reason_code" TEXT NOT NULL,
    "note" TEXT,
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_stock_movements_variant_created"
  ON "commerce"."stock_movements" ("variant_id", "created_at" DESC);

ALTER TABLE "commerce"."stock_movements"
  ADD CONSTRAINT "stock_movements_variant_id_fkey"
  FOREIGN KEY ("variant_id") REFERENCES "commerce"."product_variants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "commerce"."block_stock_movement_mutation"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "commerce"."stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "commerce"."block_stock_movement_mutation"();

-- Baseline ledger row for every existing variant.
INSERT INTO "commerce"."stock_movements"
  ("variant_id", "delta", "resulting_quantity", "reason_code", "actor_user_id")
SELECT "id", "stock_quantity", "stock_quantity", 'initial', NULL
  FROM "commerce"."product_variants";

-- ---------------------------------------------------------------------------
-- product media
-- ---------------------------------------------------------------------------

CREATE TABLE "commerce"."product_media" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "object_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width_px" INTEGER,
    "height_px" INTEGER,
    "alt_text" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_primary" BOOLEAN NOT NULL DEFAULT FALSE,
    "uploaded_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_product_media_product_sort"
  ON "commerce"."product_media" ("product_id", "sort_order");

CREATE UNIQUE INDEX "uq_product_media_primary"
  ON "commerce"."product_media" ("product_id")
  WHERE "is_primary" = TRUE AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX "uq_product_media_object_key"
  ON "commerce"."product_media" ("product_id", "object_key")
  WHERE "deleted_at" IS NULL;

ALTER TABLE "commerce"."product_media"
  ADD CONSTRAINT "product_media_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "commerce"."products"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- small additive columns
-- ---------------------------------------------------------------------------

ALTER TABLE "commerce"."grouped_members"
  ADD COLUMN "default_quantity" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "commerce"."product_download_files"
  ADD COLUMN "deleted_at" TIMESTAMPTZ;

ALTER TABLE "commerce"."catalog_facets"
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT TRUE;
