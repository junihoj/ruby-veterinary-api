import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  sortOrder: number;
  productCount: number;
}

const countSelect = {
  _count: {
    select: {
      products: { where: { published: true } },
      children: true,
    },
  },
} as const;

const adminCountSelect = {
  _count: {
    select: {
      products: true,
      children: true,
    },
  },
} as const;

/**
 * `commerce.product_categories` (M12). The tree is self-referencing; the
 * repository exposes flat rows with counts and the handlers build the tree and
 * enforce cycle/delete rules.
 */
@Injectable()
export class CategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listPublic(): Promise<CategoryRow[]> {
    const rows = await this.prisma.productCategory.findMany({
      include: countSelect,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      parentId: row.parentId,
      sortOrder: row.sortOrder,
      productCount: row._count.products,
    }));
  }

  async listAdmin(): Promise<CategoryRow[]> {
    const rows = await this.prisma.productCategory.findMany({
      include: adminCountSelect,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      parentId: row.parentId,
      sortOrder: row.sortOrder,
      productCount: row._count.products,
    }));
  }

  async findById(id: string) {
    return this.prisma.productCategory.findUnique({ where: { id } });
  }

  async slugExists(slug: string, exceptId?: string): Promise<boolean> {
    const row = await this.prisma.productCategory.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  async create(data: {
    name: string;
    slug: string;
    description: string | null;
    parentId: string | null;
    sortOrder: number;
  }) {
    return this.prisma.productCategory.create({ data });
  }

  async update(
    id: string,
    data: {
      name?: string;
      slug?: string;
      description?: string | null;
      parentId?: string | null;
      sortOrder?: number;
    },
  ) {
    return this.prisma.productCategory.update({ where: { id }, data });
  }

  async childCount(id: string): Promise<number> {
    return this.prisma.productCategory.count({ where: { parentId: id } });
  }

  async productCount(id: string): Promise<number> {
    return this.prisma.product.count({ where: { categoryId: id } });
  }

  /** Ancestor chain (nearest parent first) for cycle detection. */
  async ancestorIds(id: string): Promise<string[]> {
    const ancestors: string[] = [];
    let current = await this.prisma.productCategory.findUnique({
      where: { id },
      select: { parentId: true },
    });
    let guard = 0;
    while (current?.parentId && guard < 100) {
      ancestors.push(current.parentId);
      current = await this.prisma.productCategory.findUnique({
        where: { id: current.parentId },
        select: { parentId: true },
      });
      guard += 1;
    }
    return ancestors;
  }

  /**
   * Deletes a category after moving its products and reparenting its children.
   * The caller validates the target and emptiness rules first.
   */
  async deleteWithReassign(
    id: string,
    reassignToCategoryId: string | null,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
        where: { categoryId: id },
        data: { categoryId: reassignToCategoryId ?? undefined },
      });
      await tx.productCategory.updateMany({
        where: { parentId: id },
        data: { parentId: reassignToCategoryId ?? null },
      });
      await tx.productCategory.delete({ where: { id } });
    });
  }

  /** A category must have a target when it cannot simply be emptied. */
  async hasDependents(id: string): Promise<boolean> {
    const [children, products] = await Promise.all([
      this.childCount(id),
      this.productCount(id),
    ]);
    return children > 0 || products > 0;
  }
}
