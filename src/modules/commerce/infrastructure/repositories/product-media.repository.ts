import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface ProductMediaRow {
  id: string;
  productId: string;
  objectKey: string;
  mimeType: string;
  byteSize: number;
  widthPx: number | null;
  heightPx: number | null;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
  uploadedBy: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

/**
 * `commerce.product_media` (M12). Primary-image uniqueness is a partial index;
 * the repository clears the previous primary in the same transaction whenever a
 * new one is set.
 */
@Injectable()
export class ProductMediaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByProduct(productId: string): Promise<ProductMediaRow[]> {
    return this.prisma.productMedia.findMany({
      where: { productId, deletedAt: null },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  async findById(id: string) {
    return this.prisma.productMedia.findUnique({ where: { id } });
  }

  async findByObjectKey(productId: string, objectKey: string) {
    return this.prisma.productMedia.findFirst({
      where: { productId, objectKey, deletedAt: null },
    });
  }

  async create(input: {
    productId: string;
    objectKey: string;
    mimeType: string;
    byteSize: number;
    widthPx: number | null;
    heightPx: number | null;
    altText: string;
    sortOrder: number;
    isPrimary: boolean;
    uploadedBy: string | null;
  }): Promise<ProductMediaRow> {
    return this.prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.productMedia.updateMany({
          where: { productId: input.productId, deletedAt: null },
          data: { isPrimary: false },
        });
      }
      return tx.productMedia.create({ data: input });
    });
  }

  async update(
    id: string,
    input: {
      altText?: string;
      sortOrder?: number;
      isPrimary?: boolean;
    },
  ): Promise<ProductMediaRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.productMedia.findUnique({ where: { id } });
      if (!existing || existing.deletedAt) return null;
      if (input.isPrimary) {
        await tx.productMedia.updateMany({
          where: {
            productId: existing.productId,
            deletedAt: null,
            id: { not: id },
          },
          data: { isPrimary: false },
        });
      }
      return tx.productMedia.update({
        where: { id },
        data: {
          ...(input.altText !== undefined ? { altText: input.altText } : {}),
          ...(input.sortOrder !== undefined
            ? { sortOrder: input.sortOrder }
            : {}),
          ...(input.isPrimary !== undefined
            ? { isPrimary: input.isPrimary }
            : {}),
        },
      });
    });
  }

  async softDelete(id: string): Promise<boolean> {
    const result = await this.prisma.productMedia.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isPrimary: false },
    });
    return result.count > 0;
  }

  /** Public media URL lookup: only media on a published product is servable. */
  async findPublicById(id: string) {
    return this.prisma.productMedia.findFirst({
      where: {
        id,
        deletedAt: null,
        product: { published: true },
      },
      select: { id: true, objectKey: true },
    });
  }
}
