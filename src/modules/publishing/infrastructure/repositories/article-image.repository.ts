import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export type ArticleImageRow = Prisma.ArticleImageGetPayload<object>;

/**
 * `publishing.article_images` (M13). Owner-local CMS image metadata: one row
 * per image, never a shared media library. Cover uniqueness is a partial index;
 * the service replaces the existing cover in the same transaction.
 */
@Injectable()
export class ArticleImageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByArticle(articleId: string): Promise<ArticleImageRow[]> {
    return this.prisma.articleImage.findMany({
      where: { articleId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  async findById(id: string): Promise<ArticleImageRow | null> {
    return this.prisma.articleImage.findUnique({ where: { id } });
  }

  async findActiveCover(articleId: string): Promise<ArticleImageRow | null> {
    return this.prisma.articleImage.findFirst({
      where: { articleId, role: 'cover', deletedAt: null },
    });
  }

  async create(input: {
    articleId: string;
    role: string;
    objectKey: string;
    mimeType: string;
    byteSize: number;
    widthPx: number | null;
    heightPx: number | null;
    checksum: string | null;
    altText: string | null;
    caption: string | null;
    decorative: boolean;
    status: string;
    sortOrder: number;
    renditions?: Prisma.InputJsonValue;
    uploadedBy: string | null;
  }): Promise<ArticleImageRow> {
    return this.prisma.articleImage.create({ data: input });
  }

  async update(
    id: string,
    input: {
      altText?: string | null;
      caption?: string | null;
      decorative?: boolean;
      sortOrder?: number;
      mimeType?: string;
      byteSize?: number;
      widthPx?: number | null;
      heightPx?: number | null;
      checksum?: string | null;
      status?: string;
      renditions?: Prisma.InputJsonValue;
    },
  ): Promise<ArticleImageRow> {
    return this.prisma.articleImage.update({ where: { id }, data: input });
  }

  async softDelete(id: string): Promise<void> {
    await this.prisma.articleImage.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async findStalePending(
    olderThan: Date,
    limit = 50,
  ): Promise<ArticleImageRow[]> {
    return this.prisma.articleImage.findMany({
      where: {
        status: 'pending',
        deletedAt: null,
        createdAt: { lt: olderThan },
      },
      take: limit,
    });
  }
}
