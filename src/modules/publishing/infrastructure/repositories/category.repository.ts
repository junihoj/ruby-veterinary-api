import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

/** publishing.categories persistence; list order is the public display order. */
@Injectable()
export class CategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  findById(id: string) {
    return this.prisma.category.findUnique({ where: { id } });
  }

  findBySlug(slug: string) {
    return this.prisma.category.findUnique({ where: { slug } });
  }

  async slugExists(slug: string, exceptId?: string): Promise<boolean> {
    const row = await this.prisma.category.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  create(data: { name: string; slug: string; description: string | null }) {
    return this.prisma.category.create({ data });
  }

  update(id: string, data: Prisma.CategoryUpdateInput) {
    return this.prisma.category.update({ where: { id }, data });
  }

  async usage(id: string) {
    const rows = await this.prisma.article.groupBy({
      by: ['status'],
      where: { categoryId: id },
      _count: { _all: true },
    });
    const result = { total: 0, published: 0, draft: 0, archived: 0 };
    for (const row of rows) {
      const count = row._count._all;
      result.total += count;
      if (
        row.status === 'published' ||
        row.status === 'draft' ||
        row.status === 'archived'
      ) {
        result[row.status] = count;
      }
    }
    return result;
  }

  async delete(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.article.updateMany({
        where: { categoryId: id },
        data: { categoryId: null },
      });
      await tx.category.delete({ where: { id } });
    });
  }

  async reassignAndDelete(id: string, targetId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.article.updateMany({
        where: { categoryId: id },
        data: { categoryId: targetId },
      });
      await tx.category.delete({ where: { id } });
    });
  }
}
