import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { ProductListFilters } from '../../application/queries/list-products.query';

const categorySelect = { select: { id: true, name: true, slug: true } };

const variantInclude = {
  optionValues: {
    include: {
      optionValue: {
        include: {
          option: { select: { id: true, name: true, position: true } },
        },
      },
    },
  },
} satisfies Prisma.ProductVariantInclude;

const listInclude = {
  category: categorySelect,
  variants: {
    where: { active: true },
    orderBy: [{ isDefault: 'desc' }, { price: 'asc' }],
  },
  media: {
    where: { deletedAt: null },
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    take: 1,
  },
} satisfies Prisma.ProductInclude;

const detailInclude = {
  category: categorySelect,
  variants: {
    orderBy: [{ isDefault: 'desc' }, { price: 'asc' }],
    include: variantInclude,
  },
  options: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    include: { values: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
  },
  media: {
    where: { deletedAt: null },
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { id: 'asc' }],
  },
  downloadFiles: {
    where: { deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  },
  facets: { include: { facet: { select: { facetType: true, value: true } } } },
  groupedParent: {
    orderBy: { sortOrder: 'asc' },
    include: {
      memberProduct: {
        select: {
          id: true,
          name: true,
          slug: true,
          summary: true,
          published: true,
          variants: {
            where: { active: true },
            orderBy: [{ isDefault: 'desc' }, { price: 'asc' }],
          },
        },
      },
    },
  },
  compositeSlots: {
    orderBy: { position: 'asc' },
    include: {
      options: {
        orderBy: { sortOrder: 'asc' },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              published: true,
              productType: true,
            },
          },
          pinnedVariant: {
            select: { id: true, active: true, price: true, currency: true },
          },
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

/**
 * Product catalog reads/writes (commerce.md products). Public reads only see
 * published rows; admin writes go through the same detail payload so the
 * seven product shapes serialise identically everywhere.
 */
@Injectable()
export class ProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listPublished(
    limit: number,
    cursor: string | undefined,
    filters: ProductListFilters,
  ) {
    const byFacet = (
      facetType: string,
      value: string,
    ): Prisma.ProductWhereInput => ({
      facets: {
        some: {
          facet: { facetType, value: { equals: value, mode: 'insensitive' } },
        },
      },
    });

    return this.prisma.product.findMany({
      where: {
        published: true,
        ...(filters.category ? { category: { slug: filters.category } } : {}),
        ...(filters.q
          ? {
              OR: [
                { name: { contains: filters.q, mode: 'insensitive' } },
                { summary: { contains: filters.q, mode: 'insensitive' } },
              ],
            }
          : {}),
        AND: [
          ...(filters.petType ? [byFacet('pet_type', filters.petType)] : []),
          ...(filters.lifeStage
            ? [byFacet('life_stage', filters.lifeStage)]
            : []),
          ...(filters.condition
            ? [byFacet('health_condition', filters.condition)]
            : []),
        ],
      },
      include: listInclude,
      orderBy: [{ featured: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findPublishedBySlug(slug: string) {
    return this.prisma.product.findFirst({
      where: { slug, published: true },
      include: detailInclude,
    });
  }

  async findDetail(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      include: detailInclude,
    });
  }

  async findVariantWithProduct(variantId: string) {
    return this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: { include: { category: categorySelect } } },
    });
  }

  async findAdminDetail(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      include: detailInclude,
    });
  }

  async listAdmin(
    filters: {
      status?: string;
      type?: string;
      category?: string;
      q?: string;
      published?: boolean;
    },
    limit: number,
    cursor?: string,
  ) {
    return this.prisma.product.findMany({
      where: {
        ...(filters.status ? { catalogStatus: filters.status } : {}),
        ...(filters.type ? { productType: filters.type } : {}),
        ...(filters.category ? { category: { slug: filters.category } } : {}),
        ...(filters.published !== undefined
          ? { published: filters.published }
          : {}),
        ...(filters.q
          ? {
              OR: [
                { name: { contains: filters.q, mode: 'insensitive' } },
                { slug: { contains: filters.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: detailInclude,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findBySku(sku: string, exceptVariantId?: string) {
    return this.prisma.productVariant.findFirst({
      where: {
        sku,
        ...(exceptVariantId ? { id: { not: exceptVariantId } } : {}),
      },
      select: { id: true },
    });
  }

  async findVariantById(variantId: string) {
    return this.prisma.productVariant.findUnique({ where: { id: variantId } });
  }

  async countActiveVariants(productId: string): Promise<number> {
    return this.prisma.productVariant.count({
      where: { productId, active: true },
    });
  }

  async clearDefaultVariant(
    productId: string,
    exceptVariantId?: string,
  ): Promise<void> {
    await this.prisma.productVariant.updateMany({
      where: {
        productId,
        isDefault: true,
        ...(exceptVariantId ? { id: { not: exceptVariantId } } : {}),
      },
      data: { isDefault: false },
    });
  }

  async createVariant(
    productId: string,
    data: {
      name: string;
      sku: string;
      price: string;
      compareAtPrice: string | null;
      currency: string;
      stockQuantity: number;
      lowStockThreshold: number | null;
      weightGrams: number | null;
      isDefault: boolean;
      active: boolean;
      optionSignature: string | null;
      optionValueIds: string[];
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.productVariant.updateMany({
          where: { productId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const variant = await tx.productVariant.create({
        data: {
          productId,
          name: data.name,
          sku: data.sku,
          price: data.price,
          compareAtPrice: data.compareAtPrice,
          currency: data.currency,
          stockQuantity: data.stockQuantity,
          lowStockThreshold: data.lowStockThreshold,
          weightGrams: data.weightGrams,
          isDefault: data.isDefault,
          active: data.active,
          optionSignature: data.optionSignature,
        },
      });
      if (data.stockQuantity !== 0) {
        await tx.stockMovement.create({
          data: {
            variantId: variant.id,
            delta: data.stockQuantity,
            resultingQuantity: data.stockQuantity,
            reasonCode: 'initial',
          },
        });
      }
      if (data.optionValueIds.length > 0) {
        await tx.productVariantOptionValue.createMany({
          data: data.optionValueIds.map((optionValueId) => ({
            variantId: variant.id,
            optionValueId,
          })),
          skipDuplicates: true,
        });
      }
      return variant;
    });
  }

  async deactivateVariant(variantId: string): Promise<void> {
    await this.prisma.productVariant.update({
      where: { id: variantId },
      data: { active: false },
    });
  }

  async setVariantOptionValues(
    variantId: string,
    optionValueIds: string[],
    optionSignature: string | null,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.productVariantOptionValue.deleteMany({
        where: { variantId },
      });
      if (optionValueIds.length > 0) {
        await tx.productVariantOptionValue.createMany({
          data: optionValueIds.map((optionValueId) => ({
            variantId,
            optionValueId,
          })),
          skipDuplicates: true,
        });
      }
      await tx.productVariant.update({
        where: { id: variantId },
        data: { optionSignature },
      });
    });
  }

  async findOptionValuesByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.prisma.productOptionValue.findMany({
      where: { id: { in: ids } },
      include: {
        option: { select: { id: true, productId: true, name: true } },
      },
    });
  }

  async countVariantOptionLinks(productId: string): Promise<number> {
    return this.prisma.productVariantOptionValue.count({
      where: { variant: { productId } },
    });
  }

  async replaceOptions(
    productId: string,
    options: Array<{
      name: string;
      position: number;
      values: Array<{ value: string; position: number }>;
    }>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.productVariantOptionValue.deleteMany({
        where: { variant: { productId } },
      });
      await tx.productVariant.updateMany({
        where: { productId },
        data: { optionSignature: null },
      });
      await tx.productOptionValue.deleteMany({
        where: { option: { productId } },
      });
      await tx.productOption.deleteMany({ where: { productId } });
      for (const [index, option] of options.entries()) {
        await tx.productOption.create({
          data: {
            productId,
            name: option.name,
            position: option.position ?? index,
            values: {
              create: option.values.map((value, valueIndex) => ({
                value: value.value,
                position: value.position ?? valueIndex,
              })),
            },
          },
        });
      }
    });
  }

  async findSlotById(id: string) {
    return this.prisma.compositeSlot.findUnique({
      where: { id },
      include: { product: { select: { id: true, productType: true } } },
    });
  }

  async createSlot(
    productId: string,
    data: {
      name: string;
      description: string | null;
      position: number;
      minSelect: number;
      maxSelect: number;
    },
  ) {
    return this.prisma.compositeSlot.create({
      data: { compositeProductId: productId, ...data },
    });
  }

  async updateSlot(
    id: string,
    data: {
      name?: string;
      description?: string | null;
      position?: number;
      minSelect?: number;
      maxSelect?: number;
    },
  ) {
    return this.prisma.compositeSlot.update({ where: { id }, data });
  }

  async deleteSlot(id: string): Promise<void> {
    await this.prisma.compositeSlot.delete({ where: { id } });
  }

  async findSlotOptionById(id: string) {
    return this.prisma.compositeSlotOption.findUnique({
      where: { id },
      include: { slot: { select: { id: true, compositeProductId: true } } },
    });
  }

  async createSlotOption(
    slotId: string,
    data: {
      productId: string;
      componentVariantId: string | null;
      quantity: number;
      priceOverride: string | null;
      sortOrder: number;
    },
  ) {
    return this.prisma.compositeSlotOption.create({
      data: { slotId, ...data },
    });
  }

  async updateSlotOption(
    id: string,
    data: {
      componentVariantId?: string | null;
      quantity?: number;
      priceOverride?: string | null;
      sortOrder?: number;
    },
  ) {
    return this.prisma.compositeSlotOption.update({ where: { id }, data });
  }

  async deleteSlotOption(id: string): Promise<void> {
    await this.prisma.compositeSlotOption.delete({ where: { id } });
  }

  async setGroupedMembers(
    productId: string,
    members: Array<{
      productId: string;
      defaultQuantity: number;
      sortOrder: number;
    }>,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.groupedMember.deleteMany({
        where: { groupedProductId: productId },
      });
      if (members.length > 0) {
        await tx.groupedMember.createMany({
          data: members.map((member) => ({
            groupedProductId: productId,
            memberProductId: member.productId,
            defaultQuantity: member.defaultQuantity,
            sortOrder: member.sortOrder,
          })),
        });
      }
    });
  }

  async listDownloadFiles(productId: string) {
    return this.prisma.productDownloadFile.findMany({
      where: { productId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  async findDownloadFile(id: string) {
    return this.prisma.productDownloadFile.findUnique({ where: { id } });
  }

  async updateDownloadFile(
    id: string,
    data: { fileName?: string; sortOrder?: number },
  ) {
    return this.prisma.productDownloadFile.update({ where: { id }, data });
  }

  async softDeleteDownloadFile(id: string): Promise<void> {
    await this.prisma.productDownloadFile.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async updateCatalog(
    id: string,
    data: {
      catalogStatus: string;
      published: boolean;
      publishedAt?: Date | null;
      archivedAt?: Date | null;
      reviewRequestedAt?: Date | null;
    },
  ) {
    return this.prisma.product.update({
      where: { id },
      data,
      include: detailInclude,
    });
  }

  async findManyForSellability(limit: number, cursor?: string) {
    return this.prisma.product.findMany({
      where: { published: true },
      include: detailInclude,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  /**
   * Composite product with everything composite cart-add needs: slots with
   * their per-slot min/max, options with candidate flags, and the resolved
   * component variant (pinned variant, else the candidate's default active
   * one) carrying price and stock for the advisory check.
   */
  async findCompositeForCart(productId: string) {
    return this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        published: true,
        productType: true,
        pricingMode: true,
        requiresPrescription: true,
        isVirtual: true,
        isDownloadable: true,
        variants: {
          where: { active: true },
          orderBy: [{ isDefault: 'desc' }, { price: 'asc' }],
          select: {
            id: true,
            isDefault: true,
            price: true,
            currency: true,
            stockQuantity: true,
            stockReserved: true,
          },
        },
        compositeSlots: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            minSelect: true,
            maxSelect: true,
            options: {
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                productId: true,
                componentVariantId: true,
                quantity: true,
                priceOverride: true,
                product: {
                  select: {
                    id: true,
                    published: true,
                    productType: true,
                    requiresPrescription: true,
                    isVirtual: true,
                    isDownloadable: true,
                    variants: {
                      where: { active: true, isDefault: true },
                      take: 1,
                      select: {
                        id: true,
                        price: true,
                        currency: true,
                        stockQuantity: true,
                        stockReserved: true,
                      },
                    },
                  },
                },
                pinnedVariant: {
                  select: {
                    id: true,
                    active: true,
                    price: true,
                    currency: true,
                    stockQuantity: true,
                    stockReserved: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  /** Slot identities for deriving a sum composite's product from components. */
  async findSlotsByIds(slotIds: string[]) {
    if (slotIds.length === 0) return [];
    return this.prisma.compositeSlot.findMany({
      where: { id: { in: slotIds } },
      select: { id: true, compositeProductId: true },
    });
  }

  async findCategory(id: string) {
    return this.prisma.productCategory.findUnique({ where: { id } });
  }

  async slugExists(slug: string, exceptId?: string): Promise<boolean> {
    const row = await this.prisma.product.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  async createProduct(data: {
    categoryId: string;
    name: string;
    slug: string;
    summary: string;
    productType: string;
    isVirtual: boolean;
    isDownloadable: boolean;
    pricingMode: string | null;
    externalUrl: string | null;
    buttonText: string | null;
    requiresPrescription: boolean;
    requiresPetClaim: boolean;
    published: boolean;
    catalogStatus: string;
    featured: boolean;
    descriptionMd: string | null;
  }) {
    return this.prisma.product.create({ data, include: detailInclude });
  }

  async updateProduct(id: string, data: Prisma.ProductUpdateInput) {
    return this.prisma.product.update({
      where: { id },
      data,
      include: detailInclude,
    });
  }

  /**
   * Variant maintenance. Setting stockQuantity below the currently reserved
   * count is an explicit staff override (available clamps at 0 on read).
   */
  async updateVariant(
    variantId: string,
    data: Prisma.ProductVariantUpdateInput,
  ) {
    return this.prisma.productVariant.update({
      where: { id: variantId },
      data,
    });
  }
}
