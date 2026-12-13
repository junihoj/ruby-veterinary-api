import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../src/generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface ServiceRow {
  id: string;
  name: string;
  slug: string;
  summary: string;
  descriptionMd: string | null;
  baselinePrice: Prisma.Decimal | null;
  currency: string | null;
  category: string;
  featured: boolean;
  requiresAppointment: boolean;
  published: boolean;
  sortOrder: number;
  imageObjectKey?: string | null;
  imageMimeType?: string | null;
  imageByteSize?: number | null;
  imageWidthPx?: number | null;
  imageHeightPx?: number | null;
  imageChecksum?: string | null;
  imageAltText?: string | null;
  imageDecorative?: boolean;
  imageStatus?: string | null;
  imageRenditions?: unknown;
  imageUpdatedAt?: Date | null;
}

/**
 * Service repository (content). Only published services are public; admin
 * reads include drafts. M13 adds owner-local image metadata.
 */
@Injectable()
export class ServiceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPublished(limit = 20, cursor?: string): Promise<ServiceRow[]> {
    return this.prisma.service.findMany({
      where: { published: true, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findBySlug(slug: string): Promise<ServiceRow | null> {
    return this.prisma.service.findFirst({
      where: { slug, published: true, deletedAt: null },
    });
  }

  async listAdmin(
    filters: { status?: string; q?: string; category?: string },
    limit: number,
    cursor?: string,
  ) {
    return this.prisma.service.findMany({
      where: {
        deletedAt: null,
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.status === 'published'
          ? { published: true }
          : filters.status === 'draft'
            ? { published: false }
            : {}),
        ...(filters.q
          ? {
              OR: [
                { name: { contains: filters.q, mode: 'insensitive' } },
                { summary: { contains: filters.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findAdminById(id: string) {
    return this.prisma.service.findFirst({
      where: { id, deletedAt: null },
    });
  }

  async slugExists(slug: string, exceptId?: string) {
    const row = await this.prisma.service.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  async create(data: {
    clinicId: string;
    name: string;
    slug: string;
    summary: string;
    descriptionMd: string | null;
    baselinePrice: string | null;
    currency: string | null;
    category: string;
    featured: boolean;
    requiresAppointment: boolean;
    published: boolean;
    sortOrder: number;
  }) {
    return this.prisma.service.create({ data });
  }

  async update(id: string, data: Prisma.ServiceUpdateInput) {
    return this.prisma.service.update({ where: { id }, data });
  }

  async findStalePendingImages(olderThan: Date, limit = 50) {
    return this.prisma.service.findMany({
      where: {
        deletedAt: null,
        imageStatus: 'pending',
        imageUpdatedAt: { lt: olderThan },
      },
      take: limit,
    });
  }

  async softDelete(id: string): Promise<void> {
    await this.prisma.service.update({
      where: { id },
      data: { deletedAt: new Date(), published: false },
    });
  }
}
