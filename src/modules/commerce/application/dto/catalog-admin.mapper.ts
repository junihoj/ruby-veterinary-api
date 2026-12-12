import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import {
  AdminDownloadFileDto,
  AdminProductDetailDto,
  AdminProductSummaryDto,
  SellabilityBlockerDto,
} from './commerce.responses.dto';
import {
  toProductDetail,
  toProductSummary,
  type ProductDetailRow,
} from './commerce.mapper';

type DateLike = { toISOString(): string };

export interface AdminProductRow extends ProductDetailRow {
  catalogStatus: string;
  publishedAt: DateLike | null;
  archivedAt: DateLike | null;
  reviewRequestedAt: DateLike | null;
  updatedAt: DateLike;
  downloadFiles: Array<{
    id: string;
    fileName: string;
    objectKey: string;
    fileSizeBytes: number;
    mimeType: string;
    sortOrder: number;
    createdAt: DateLike;
  }>;
}

export function toAdminProductSummary(
  row: AdminProductRow,
  blockerCount: number,
): AdminProductSummaryDto {
  const base = toProductSummary(row);
  return {
    id: base.id,
    name: base.name,
    slug: base.slug,
    productType: base.productType,
    catalogStatus: row.catalogStatus,
    published: row.published,
    category: base.category,
    fromPrice: base.fromPrice,
    currency: base.currency,
    variantCount: row.variants.filter((variant) => variant.active).length,
    primaryImage: base.primaryImage ?? null,
    blockerCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminDownloadFile(
  productId: string,
  row: AdminProductRow['downloadFiles'][number],
): AdminDownloadFileDto {
  return {
    id: PrefixedId.format('downloadFile', row.id),
    productId: PrefixedId.format('product', productId),
    fileName: row.fileName,
    objectKey: row.objectKey,
    fileSizeBytes: row.fileSizeBytes,
    mimeType: row.mimeType,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toAdminProductDetail(
  row: AdminProductRow,
  blockers: SellabilityBlockerDto[],
): AdminProductDetailDto {
  const base = toProductDetail(row);
  return {
    ...base,
    catalogStatus: row.catalogStatus,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    reviewRequestedAt: row.reviewRequestedAt
      ? row.reviewRequestedAt.toISOString()
      : null,
    media: base.media ?? [],
    options: base.options ?? [],
    downloadFiles: row.downloadFiles.map((file) =>
      toAdminDownloadFile(row.id, file),
    ),
    blockers,
  };
}
