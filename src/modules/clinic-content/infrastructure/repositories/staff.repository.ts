import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../src/generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface StaffProfileRow {
  id: string;
  userId: string;
  displayName: string;
  slug: string;
  title: string;
  credentials: string[];
  accreditations: string[];
  bioMd: string | null;
  photoObjectKey: string | null;
  photoMimeType?: string | null;
  photoByteSize?: number | null;
  photoWidthPx?: number | null;
  photoHeightPx?: number | null;
  photoChecksum?: string | null;
  photoAltText?: string | null;
  photoDecorative?: boolean;
  photoStatus?: string | null;
  photoRenditions?: unknown;
  photoUpdatedAt?: Date | null;
  specialisms: string[];
  published: boolean;
  sortOrder: number;
  deletedAt?: Date | null;
}

/**
 * Staff profile repository (content). Only published, non-deleted profiles
 * are public; admin reads include drafts.
 */
@Injectable()
export class StaffRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPublished(limit = 20, cursor?: string): Promise<StaffProfileRow[]> {
    return this.prisma.staffProfile.findMany({
      where: { published: true, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async findPublishedById(id: string): Promise<StaffProfileRow | null> {
    return this.prisma.staffProfile.findFirst({
      where: { id, published: true, deletedAt: null },
    });
  }

  async findPublishedBySlug(slug: string): Promise<StaffProfileRow | null> {
    return this.prisma.staffProfile.findFirst({
      where: { slug, published: true, deletedAt: null },
    });
  }

  async slugExists(slug: string, exceptId?: string): Promise<boolean> {
    const row = await this.prisma.staffProfile.findFirst({
      where: { slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    return row !== null;
  }

  async findPublishedByUserId(userId: string): Promise<StaffProfileRow | null> {
    return this.prisma.staffProfile.findFirst({
      where: { userId, published: true, deletedAt: null },
    });
  }

  async findPublishedByIds(ids: string[]): Promise<StaffProfileRow[]> {
    if (ids.length === 0) return [];
    return this.prisma.staffProfile.findMany({
      where: { id: { in: ids }, published: true, deletedAt: null },
    });
  }

  async listAdmin(
    filters: { status?: string; q?: string },
    limit: number,
    cursor?: string,
  ) {
    return this.prisma.staffProfile.findMany({
      where: {
        deletedAt: null,
        ...(filters.status === 'published'
          ? { published: true }
          : filters.status === 'draft'
            ? { published: false }
            : {}),
        ...(filters.q
          ? {
              OR: [
                { displayName: { contains: filters.q, mode: 'insensitive' } },
                { title: { contains: filters.q, mode: 'insensitive' } },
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
    return this.prisma.staffProfile.findFirst({
      where: { id, deletedAt: null },
    });
  }

  async findByUserIdAny(userId: string) {
    return this.prisma.staffProfile.findFirst({
      where: { userId, deletedAt: null },
    });
  }

  /** Includes soft-deleted rows so revival respects the userId unique index. */
  async findByUserIdIncludingDeleted(userId: string) {
    return this.prisma.staffProfile.findFirst({ where: { userId } });
  }

  async create(data: {
    userId: string;
    displayName: string;
    slug: string;
    title: string;
    credentials: string[];
    accreditations: string[];
    bioMd: string | null;
    specialisms: string[];
    published: boolean;
    sortOrder: number;
  }) {
    return this.prisma.staffProfile.create({ data });
  }

  async update(id: string, data: Prisma.StaffProfileUpdateInput) {
    return this.prisma.staffProfile.update({ where: { id }, data });
  }

  async findStalePendingPhotos(olderThan: Date, limit = 50) {
    return this.prisma.staffProfile.findMany({
      where: {
        deletedAt: null,
        photoStatus: 'pending',
        photoUpdatedAt: { lt: olderThan },
      },
      take: limit,
    });
  }

  async softDelete(id: string): Promise<void> {
    await this.prisma.staffProfile.update({
      where: { id },
      data: { deletedAt: new Date(), published: false },
    });
  }
}
