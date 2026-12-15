import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

/** publishing.tags persistence. */
@Injectable()
export class TagRepository {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.tag.findMany({ orderBy: { name: 'asc' } });
  }

  findById(id: string) {
    return this.prisma.tag.findUnique({ where: { id } });
  }

  async findByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.prisma.tag.findMany({ where: { id: { in: ids } } });
  }

  async slugExists(slug: string, exceptId?: string): Promise<boolean> {
    const row = await this.prisma.tag.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  create(data: { name: string; slug: string }) {
    return this.prisma.tag.create({ data });
  }

  update(id: string, data: Prisma.TagUpdateInput) {
    return this.prisma.tag.update({ where: { id }, data });
  }

  async usage(id: string) {
    const rows = await this.prisma.articleTag.findMany({
      where: { tagId: id },
      select: { article: { select: { status: true } } },
    });
    const result = { total: rows.length, published: 0, draft: 0, archived: 0 };
    for (const row of rows) {
      const status = row.article.status;
      if (
        status === 'published' ||
        status === 'draft' ||
        status === 'archived'
      ) {
        result[status] += 1;
      }
    }
    return result;
  }

  async delete(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.articleTag.deleteMany({ where: { tagId: id } });
      await tx.tag.delete({ where: { id } });
    });
  }

  async reassignAndDelete(id: string, targetId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [sourceLinks, targetLinks] = await Promise.all([
        tx.articleTag.findMany({
          where: { tagId: id },
          select: { articleId: true },
        }),
        tx.articleTag.findMany({
          where: { tagId: targetId },
          select: { articleId: true },
        }),
      ]);
      const existing = new Set(targetLinks.map((link) => link.articleId));
      const toCreate = sourceLinks
        .map((link) => link.articleId)
        .filter((articleId) => !existing.has(articleId));
      await tx.articleTag.deleteMany({ where: { tagId: id } });
      if (toCreate.length > 0) {
        await tx.articleTag.createMany({
          data: toCreate.map((articleId) => ({
            articleId,
            tagId: targetId,
          })),
          skipDuplicates: true,
        });
      }
      await tx.tag.delete({ where: { id } });
    });
  }
}
