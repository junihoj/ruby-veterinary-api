import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface DocumentRow {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  category?: string | null;
  objectKey: string;
  mimeType: string;
  byteSize: number;
  published: boolean;
  updatedAt?: Date;
}

/**
 * Downloadable document repository (content). Only published, non-deleted
 * documents are public; bytes never pass through the API (ADR-0016). M13 adds
 * admin/version reads.
 */
@Injectable()
export class DocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPublished(limit = 20, cursor?: string): Promise<DocumentRow[]> {
    return this.prisma.downloadableDocument.findMany({
      where: { published: true, deletedAt: null },
      orderBy: { id: 'asc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findById(id: string): Promise<DocumentRow | null> {
    return this.prisma.downloadableDocument.findFirst({
      where: { id, published: true, deletedAt: null },
    });
  }

  async listAdmin(limit: number, cursor?: string) {
    return this.prisma.downloadableDocument.findMany({
      where: { deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findAdminById(id: string) {
    return this.prisma.downloadableDocument.findFirst({
      where: { id, deletedAt: null },
      include: { versions: { orderBy: { version: 'desc' } } },
    });
  }

  async slugExists(slug: string, exceptId?: string) {
    const row = await this.prisma.downloadableDocument.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  async create(data: {
    title: string;
    slug: string;
    description: string | null;
    category: string | null;
    objectKey: string;
    mimeType: string;
    byteSize: number;
    published: boolean;
  }) {
    return this.prisma.downloadableDocument.create({ data });
  }

  async update(id: string, data: Record<string, unknown>) {
    return this.prisma.downloadableDocument.update({ where: { id }, data });
  }

  async replaceFile(
    id: string,
    data: {
      objectKey: string;
      mimeType: string;
      byteSize: number;
      createdBy: string;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.downloadableDocument.findUniqueOrThrow({
        where: { id },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      });
      const nextVersion = (current.versions[0]?.version ?? 0) + 1;
      await tx.documentVersion.create({
        data: {
          documentId: id,
          version: nextVersion,
          objectKey: current.objectKey,
          mimeType: current.mimeType,
          byteSize: current.byteSize,
          createdBy: current.versions[0]?.createdBy ?? null,
        },
      });
      return tx.downloadableDocument.update({
        where: { id },
        data: {
          objectKey: data.objectKey,
          mimeType: data.mimeType,
          byteSize: data.byteSize,
        },
      });
    });
  }

  async softDelete(id: string): Promise<void> {
    await this.prisma.downloadableDocument.update({
      where: { id },
      data: { deletedAt: new Date(), published: false },
    });
  }
}
