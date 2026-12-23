import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/**
 * `commerce.catalog_facets` + `product_facets` (M12). Definitions are typed
 * (`pet_type | life_stage | health_condition`); product links are replaced
 * atomically.
 */
@Injectable()
export class CatalogFacetRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listAll() {
    return this.prisma.catalogFacet.findMany({
      orderBy: [{ facetType: 'asc' }, { sortOrder: 'asc' }, { value: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
  }

  async listActive() {
    return this.prisma.catalogFacet.findMany({
      where: { active: true },
      orderBy: [{ facetType: 'asc' }, { sortOrder: 'asc' }, { value: 'asc' }],
    });
  }

  async findById(id: string) {
    return this.prisma.catalogFacet.findUnique({ where: { id } });
  }

  async findByTypeSlug(facetType: string, slug: string) {
    return this.prisma.catalogFacet.findFirst({
      where: { facetType, slug },
    });
  }

  async slugExists(facetType: string, slug: string, exceptId?: string) {
    const row = await this.prisma.catalogFacet.findFirst({
      where: {
        facetType,
        slug,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    return row !== null;
  }

  async create(data: {
    facetType: string;
    value: string;
    slug: string;
    sortOrder: number;
    active: boolean;
  }) {
    return this.prisma.catalogFacet.create({ data });
  }

  async update(
    id: string,
    data: {
      value?: string;
      slug?: string;
      sortOrder?: number;
      active?: boolean;
    },
  ) {
    return this.prisma.catalogFacet.update({ where: { id }, data });
  }

  async linkCount(id: string): Promise<number> {
    return this.prisma.productFacet.count({ where: { facetId: id } });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.catalogFacet.delete({ where: { id } });
  }

  async setProductFacets(productId: string, facetIds: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.productFacet.deleteMany({ where: { productId } });
      if (facetIds.length > 0) {
        await tx.productFacet.createMany({
          data: facetIds.map((facetId) => ({ productId, facetId })),
          skipDuplicates: true,
        });
      }
    });
  }

  async productIdsForFacet(facetId: string): Promise<number> {
    return this.prisma.productFacet.count({ where: { facetId } });
  }
}
