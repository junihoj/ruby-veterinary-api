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
}
