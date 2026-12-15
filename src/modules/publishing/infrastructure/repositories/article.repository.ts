import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { badRequest } from '../../application/errors';

const categorySelect = { select: { id: true, name: true, slug: true } };

const cardInclude = {
  category: categorySelect,
  tags: {
    include: {
      tag: { select: { id: true, name: true, slug: true } },
    },
    orderBy: { tag: { name: 'asc' } },
  },
  images: {
    where: { deletedAt: null },
    orderBy: { sortOrder: 'asc' },
  },
} satisfies Prisma.ArticleInclude;

const detailInclude = {
  ...cardInclude,
  seoMetadata: true,
  relationsFrom: {
    orderBy: { weight: 'asc' },
    include: {
      relatedArticle: { include: cardInclude },
    },
  },
} satisfies Prisma.ArticleInclude;

export type ArticleCardRow = Prisma.ArticleGetPayload<{
  include: typeof cardInclude;
}>;
export type ArticleDetailRow = Prisma.ArticleGetPayload<{
  include: typeof detailInclude;
}>;

export interface ArticleListFilters {
  category?: string;
  tag?: string;
  status?: string;
  q?: string;
}

export interface ArticleCreateData {
  slug: string;
  title: string;
  excerpt: string | null;
  bodyMd: string;
  coverObjectKey: string | null;
  categoryId: string | null;
  authorProfileId: string | null;
  tagIds: string[];
  relatedArticleIds: string[];
  seo: SeoValues | null;
}

export interface SeoValues {
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalPath: string | null;
  noIndex: boolean;
}

/**
 * Publishing article persistence. Public reads only ever see `published`
 * rows; staff reads use the same shape but include every status. List
 * cursors are bare UUIDs already parsed at the HTTP boundary.
 */
@Injectable()
export class ArticleRepository {
  constructor(private readonly prisma: PrismaService) {}

  private async assertCursor(cursor?: string): Promise<void> {
    if (!cursor) return;
    const row = await this.prisma.article.findUnique({
      where: { id: cursor },
      select: { id: true },
    });
    if (!row) throw badRequest('Invalid cursor.');
  }

  async listPublished(
    limit: number,
    cursor?: string,
    filters: ArticleListFilters = {},
  ): Promise<ArticleCardRow[]> {
    await this.assertCursor(cursor);
    return this.prisma.article.findMany({
      where: {
        status: 'published',
        ...(filters.category ? { category: { slug: filters.category } } : {}),
        ...(filters.tag
          ? { tags: { some: { tag: { slug: filters.tag } } } }
          : {}),
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: cardInclude,
    });
  }

  async listAdmin(
    limit: number,
    cursor?: string,
    filters: ArticleListFilters = {},
  ): Promise<ArticleCardRow[]> {
    await this.assertCursor(cursor);
    return this.prisma.article.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.category ? { category: { slug: filters.category } } : {}),
        ...(filters.tag
          ? { tags: { some: { tag: { slug: filters.tag } } } }
          : {}),
        ...(filters.q
          ? {
              OR: [
                { title: { contains: filters.q, mode: 'insensitive' } },
                { slug: { contains: filters.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: cardInclude,
    });
  }

  async findPublishedBySlug(slug: string): Promise<ArticleDetailRow | null> {
    return this.prisma.article.findFirst({
      where: { slug, status: 'published' },
      include: detailInclude,
    });
  }

  async findAdminById(id: string): Promise<ArticleDetailRow | null> {
    return this.prisma.article.findUnique({
      where: { id },
      include: detailInclude,
    });
  }

  async findRelatedPublished(
    categoryId: string,
    excludeId: string,
    limit = 3,
  ): Promise<ArticleCardRow[]> {
    return this.prisma.article.findMany({
      where: {
        status: 'published',
        categoryId,
        id: { not: excludeId },
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      include: cardInclude,
    });
  }

  async findByIds(ids: string[]): Promise<Array<{ id: string }>> {
    if (ids.length === 0) return [];
    return this.prisma.article.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
  }

  async slugExists(slug: string, exceptId?: string): Promise<boolean> {
    const row = await this.prisma.article.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  async findBySlug(
    slug: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ id: string; slug: string } | null> {
    const db = tx ?? this.prisma;
    return db.article.findUnique({
      where: { slug },
      select: { id: true, slug: true },
    });
  }

  async findSlugHistoryBySlug(
    slug: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ id: string; articleId: string; slug: string } | null> {
    const db = tx ?? this.prisma;
    return db.articleSlugHistory.findUnique({
      where: { slug },
      select: { id: true, articleId: true, slug: true },
    });
  }

  async slugTakenAnywhere(
    slug: string,
    exceptArticleId?: string,
  ): Promise<boolean> {
    const [current, history] = await Promise.all([
      this.prisma.article.findFirst({
        where: {
          slug,
          ...(exceptArticleId ? { id: { not: exceptArticleId } } : {}),
        },
        select: { id: true },
      }),
      this.prisma.articleSlugHistory.findUnique({
        where: { slug },
        select: { articleId: true },
      }),
    ]);
    return (
      current !== null ||
      (history !== null && history.articleId !== exceptArticleId)
    );
  }

  async deleteSlugHistoryBySlug(
    slug: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.articleSlugHistory.deleteMany({ where: { slug } });
  }

  async recordSlugHistory(
    articleId: string,
    slug: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.articleSlugHistory.deleteMany({ where: { slug } });
    await db.articleSlugHistory.create({ data: { articleId, slug } });
  }

  async findPublishedSlugRedirect(
    slug: string,
  ): Promise<{ canonicalSlug: string } | null> {
    const row = await this.prisma.articleSlugHistory.findUnique({
      where: { slug },
      select: { article: { select: { slug: true, status: true } } },
    });
    if (
      !row ||
      row.article.status !== 'published' ||
      row.article.slug === slug
    ) {
      return null;
    }
    return { canonicalSlug: row.article.slug };
  }

  async listPublishedSlugRedirects(): Promise<
    Array<{ oldSlug: string; canonicalSlug: string }>
  > {
    const rows = await this.prisma.articleSlugHistory.findMany({
      where: { article: { status: 'published' } },
      orderBy: { slug: 'asc' },
      select: { slug: true, article: { select: { slug: true, status: true } } },
    });
    return rows
      .filter((row) => row.article.slug !== row.slug)
      .map((row) => ({
        oldSlug: row.slug,
        canonicalSlug: row.article.slug,
      }));
  }

  async findImagesForDelete(articleId: string) {
    return this.prisma.articleImage.findMany({
      where: { articleId },
      select: { objectKey: true, renditions: true },
    });
  }

  async deleteNeverPublishedArticle(
    id: string,
    seoMetadataId: string | null,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.articleTag.deleteMany({ where: { articleId: id } });
    await tx.articleRelation.deleteMany({
      where: { OR: [{ articleId: id }, { relatedArticleId: id }] },
    });
    await tx.articleImage.deleteMany({ where: { articleId: id } });
    await tx.articleSlugHistory.deleteMany({ where: { articleId: id } });
    await tx.article.delete({ where: { id } });
    if (seoMetadataId) {
      await tx.seoMetadata.deleteMany({
        where: { id: seoMetadataId, articles: { none: {} } },
      });
    }
  }

  async categoryUsage(id: string): Promise<{
    total: number;
    published: number;
    draft: number;
    archived: number;
  }> {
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

  async createArticle(data: ArticleCreateData): Promise<ArticleDetailRow> {
    return this.prisma.article.create({
      data: {
        slug: data.slug,
        title: data.title,
        excerpt: data.excerpt,
        bodyMd: data.bodyMd,
        coverObjectKey: data.coverObjectKey,
        authorProfileId: data.authorProfileId,
        status: 'draft',
        ...(data.categoryId
          ? { category: { connect: { id: data.categoryId } } }
          : {}),
        ...(data.seo ? { seoMetadata: { create: data.seo } } : {}),
        ...(data.tagIds.length
          ? {
              tags: {
                create: data.tagIds.map((tagId) => ({
                  tag: { connect: { id: tagId } },
                })),
              },
            }
          : {}),
        ...(data.relatedArticleIds.length
          ? {
              relationsFrom: {
                create: data.relatedArticleIds.map(
                  (relatedArticleId, weight) => ({
                    weight,
                    relatedArticle: { connect: { id: relatedArticleId } },
                  }),
                ),
              },
            }
          : {}),
      },
      include: detailInclude,
    });
  }

  async updateArticle(
    id: string,
    data: Prisma.ArticleUpdateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<ArticleDetailRow> {
    const db = tx ?? this.prisma;
    return db.article.update({
      where: { id },
      data,
      include: detailInclude,
    });
  }

  async updateSlug(
    articleId: string,
    oldSlug: string,
    newSlug: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const current = await tx.article.findUnique({
      where: { slug: newSlug },
      select: { id: true },
    });
    if (current && current.id !== articleId) {
      throw badRequest('Slug already in use.');
    }
    const history = await tx.articleSlugHistory.findUnique({
      where: { slug: newSlug },
      select: { articleId: true },
    });
    if (history) {
      if (history.articleId !== articleId) {
        throw badRequest('Slug already in use.');
      }
      await tx.articleSlugHistory.delete({ where: { slug: newSlug } });
    }
    if (oldSlug !== newSlug) {
      await tx.articleSlugHistory.deleteMany({ where: { slug: oldSlug } });
      await tx.articleSlugHistory.create({
        data: { articleId, slug: oldSlug },
      });
    }
  }

  async tagUsage(id: string): Promise<{
    total: number;
    published: number;
    draft: number;
    archived: number;
  }> {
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

  async deleteArticle(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.article.delete({ where: { id } });
  }
}
