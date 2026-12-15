import { Injectable } from '@nestjs/common';
import type {
  NewsletterSubscriber,
  Prisma,
} from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

/** publishing.newsletter_subscribers persistence (double opt-in, M9). */
@Injectable()
export class NewsletterRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.newsletterSubscriber.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.prisma.newsletterSubscriber.findUnique({ where: { id } });
  }

  create(
    data: {
      email: string;
      status: 'pending';
      consentedAt: Date;
      source: string | null;
    },
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    return db.newsletterSubscriber.create({ data });
  }

  reactivate(id: string, source: string | null, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    return db.newsletterSubscriber.update({
      where: { id },
      data: {
        status: 'pending',
        consentedAt: new Date(),
        confirmedAt: null,
        source,
      },
    });
  }

  touchPending(
    id: string,
    source: string | null,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    return db.newsletterSubscriber.update({
      where: { id },
      data: { source },
    });
  }

  async confirm(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NewsletterSubscriber | null> {
    const db = tx ?? this.prisma;
    const result = await db.newsletterSubscriber.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'confirmed', confirmedAt: new Date() },
    });
    if (result.count === 0) return null;
    return db.newsletterSubscriber.findUnique({ where: { id } });
  }

  async unsubscribe(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NewsletterSubscriber | null> {
    const db = tx ?? this.prisma;
    await db.newsletterSubscriber.updateMany({
      where: { id, status: { not: 'unsubscribed' } },
      data: { status: 'unsubscribed' },
    });
    return db.newsletterSubscriber.findUnique({ where: { id } });
  }

  /** M14 export: newsletter state for an email, null when never subscribed. */
  async exportByEmail(email: string) {
    const row = await this.prisma.newsletterSubscriber.findUnique({
      where: { email },
    });
    if (!row) return null;
    return {
      status: row.status,
      source: row.source,
      consentedAt: row.consentedAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** Dashboard counts; unsubscribed rows are excluded. */
  async getCounts(): Promise<{ pending: number; confirmed: number }> {
    const rows = await this.prisma.newsletterSubscriber.groupBy({
      by: ['status'],
      where: { status: { in: ['pending', 'confirmed'] } },
      _count: { _all: true },
    });
    const result = { pending: 0, confirmed: 0 };
    for (const row of rows) {
      if (row.status === 'pending') result.pending = row._count._all;
      if (row.status === 'confirmed') result.confirmed = row._count._all;
    }
    return result;
  }

  private adminWhere(
    filters: NewsletterAdminFilters,
    includeStatus: boolean,
  ): Prisma.NewsletterSubscriberWhereInput {
    return {
      ...(includeStatus && filters.status ? { status: filters.status } : {}),
      ...(filters.q
        ? { email: { contains: filters.q, mode: 'insensitive' } }
        : {}),
      ...(filters.source ? { source: filters.source } : {}),
      ...(filters.from || filters.to
        ? {
            createdAt: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };
  }

  async listAdmin(
    limit: number,
    cursor: string | undefined,
    filters: NewsletterAdminFilters,
  ): Promise<NewsletterSubscriber[]> {
    if (cursor) {
      const existing = await this.prisma.newsletterSubscriber.findUnique({
        where: { id: cursor },
        select: { id: true },
      });
      if (!existing) throw new Error('invalid-cursor');
    }
    return this.prisma.newsletterSubscriber.findMany({
      where: this.adminWhere(filters, true),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async listAdminAll(
    filters: NewsletterAdminFilters,
  ): Promise<NewsletterSubscriber[]> {
    return this.prisma.newsletterSubscriber.findMany({
      where: this.adminWhere(filters, true),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async adminCounts(filters: NewsletterAdminFilters): Promise<{
    pending: number;
    confirmed: number;
    unsubscribed: number;
    total: number;
  }> {
    const rows = await this.prisma.newsletterSubscriber.groupBy({
      by: ['status'],
      where: this.adminWhere(filters, false),
      _count: { _all: true },
    });
    const counts = { pending: 0, confirmed: 0, unsubscribed: 0, total: 0 };
    for (const row of rows) {
      const count = row._count._all;
      counts.total += count;
      if (
        row.status === 'pending' ||
        row.status === 'confirmed' ||
        row.status === 'unsubscribed'
      ) {
        counts[row.status] = count;
      }
    }
    return counts;
  }

  async suppressByEmail(email: string): Promise<number> {
    const result = await this.prisma.newsletterSubscriber.updateMany({
      where: { email: email.toLowerCase(), status: { not: 'unsubscribed' } },
      data: { status: 'unsubscribed', confirmedAt: null },
    });
    return result.count;
  }
}

export interface NewsletterAdminFilters {
  status?: string;
  q?: string;
  source?: string;
  from?: Date;
  to?: Date;
}
