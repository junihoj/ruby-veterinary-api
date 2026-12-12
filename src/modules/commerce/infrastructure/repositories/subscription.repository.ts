import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/**
 * Subscription auto-refill persistence (commerce.md subscriptions, M3b).
 * Physical simple/variable only — that guard lives in the create handler;
 * this repository owns due-row claiming and schedule advancement.
 */
@Injectable()
export class SubscriptionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByUser(userId: string) {
    return this.prisma.subscription.findMany({
      where: { userId },
      include: {
        product: { select: { id: true, name: true, slug: true } },
        variant: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async findOwned(userId: string, subscriptionId: string) {
    return this.prisma.subscription.findFirst({
      where: { id: subscriptionId, userId },
      include: {
        product: { select: { id: true, name: true, slug: true } },
        variant: { select: { id: true, name: true } },
      },
    });
  }

  async create(data: {
    userId: string;
    productId: string;
    variantId: string;
    petId: string | null;
    frequency: string;
    nextOrderAt: Date;
    authorizationRef?: string | null;
    authorizationProvider?: string | null;
    consentAt?: Date | null;
  }) {
    return this.prisma.subscription.create({
      data,
      include: {
        product: { select: { id: true, name: true, slug: true } },
        variant: { select: { id: true, name: true } },
      },
    });
  }

  /** Conditional update (unknown/foreign rows simply match nothing). */
  async updateOwned(
    userId: string,
    subscriptionId: string,
    data: {
      status?: string;
      cancelReason?: string | null;
      cancelledAt?: Date | null;
      pausedAt?: Date | null;
      activatedAt?: Date | null;
      nextOrderAt?: Date;
      nextRetryAt?: Date | null;
      renewalAttempts?: number;
      lastFailureReason?: string | null;
    },
  ) {
    const result = await this.prisma.subscription.updateMany({
      where: { id: subscriptionId, userId },
      data,
    });
    return result.count === 1;
  }

  /**
   * Due active rows for one renewal scan. Claiming is *not* done here — the
   * job claims each row with a conditional `next_order_at` advance so a
   * concurrent tick can never double-order the same due date. A retry
   * (`next_retry_at` in the future) is not due yet.
   */
  async listDue(limit: number, now: Date) {
    return this.prisma.subscription.findMany({
      where: {
        status: 'active',
        nextOrderAt: { lte: now },
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            requiresPrescription: true,
          },
        },
        variant: {
          select: {
            id: true,
            name: true,
            price: true,
            active: true,
          },
        },
      },
      orderBy: { nextOrderAt: 'asc' },
      take: limit,
    });
  }

  /** One row for the renewal job, including the stored authorization. */
  async findForRenewal(subscriptionId: string) {
    return this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      select: {
        id: true,
        userId: true,
        petId: true,
        frequency: true,
        status: true,
        nextOrderAt: true,
        renewalAttempts: true,
        authorizationRef: true,
        authorizationProvider: true,
      },
    });
  }

  /**
   * Insert-or-find the ledger row for a billing period. The unique
   * `(subscription_id, period)` constraint makes concurrent ticks converge on
   * one row; a retry bumps `attempts` on the same period.
   */
  async claimRenewal(subscriptionId: string, period: Date) {
    const existing = await this.prisma.subscriptionRenewal.findUnique({
      where: {
        subscriptionId_period: { subscriptionId, period },
      },
    });
    if (existing) {
      if (existing.status === 'succeeded' || existing.status === 'skipped') {
        return existing;
      }
      return this.prisma.subscriptionRenewal.update({
        where: { id: existing.id },
        data: { status: 'pending', attempts: { increment: 1 } },
      });
    }
    return this.prisma.subscriptionRenewal.create({
      data: { subscriptionId, period, status: 'pending', attempts: 1 },
    });
  }

  async markRenewalSucceeded(
    renewalId: string,
    orderId: string,
  ): Promise<void> {
    await this.prisma.subscriptionRenewal.updateMany({
      where: { id: renewalId, status: 'pending' },
      data: { status: 'succeeded', orderId, failureReason: null },
    });
  }

  async markRenewalFailed(
    renewalId: string,
    failureReason: string,
  ): Promise<void> {
    await this.prisma.subscriptionRenewal.updateMany({
      where: { id: renewalId, status: 'pending' },
      data: { status: 'failed', failureReason },
    });
  }

  /** Successful renewal clears dunning state and the retry gate. */
  async recordRenewalSuccess(subscriptionId: string): Promise<void> {
    await this.prisma.subscription.updateMany({
      where: { id: subscriptionId },
      data: { renewalAttempts: 0, nextRetryAt: null, lastFailureReason: null },
    });
  }

  /**
   * Failure bookkeeping: bump the attempt counter, set the dunning gate, and
   * return the new attempt count so the caller can decide to pause.
   */
  async recordRenewalFailure(
    subscriptionId: string,
    input: { failureReason: string; nextRetryAt: Date | null },
  ): Promise<void> {
    await this.prisma.subscription.updateMany({
      where: { id: subscriptionId },
      data: {
        renewalAttempts: { increment: 1 },
        nextRetryAt: input.nextRetryAt,
        lastFailureReason: input.failureReason,
      },
    });
  }

  async pauseWithReason(subscriptionId: string, reason: string): Promise<void> {
    await this.prisma.subscription.updateMany({
      where: { id: subscriptionId, status: 'active' },
      data: {
        status: 'paused',
        pausedAt: new Date(),
        lastFailureReason: reason,
        nextRetryAt: null,
      },
    });
  }

  /** Current dunning attempt count (0 for a fresh subscription). */
  async currentAttempts(subscriptionId: string): Promise<number> {
    const row = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      select: { renewalAttempts: true },
    });
    return row?.renewalAttempts ?? 0;
  }

  /**
   * Claim one due row: succeeds only when the row is still active and still
   * points at the due date the tick read (a concurrent tick or a user cancel
   * wins otherwise). Returns false when the claim was lost.
   */
  async claimDue(
    subscriptionId: string,
    dueAt: Date,
    advancedTo: Date,
  ): Promise<boolean> {
    const result = await this.prisma.subscription.updateMany({
      where: { id: subscriptionId, status: 'active', nextOrderAt: dueAt },
      data: { nextOrderAt: advancedTo },
    });
    return result.count === 1;
  }

  /** Restore a claimed window after a failed place (gateway down). */
  async reclaim(
    subscriptionId: string,
    claimedTo: Date,
    dueAt: Date,
  ): Promise<void> {
    await this.prisma.subscription.updateMany({
      where: { id: subscriptionId, status: 'active', nextOrderAt: claimedTo },
      data: { nextOrderAt: dueAt },
    });
  }

  async pause(subscriptionId: string): Promise<void> {
    await this.prisma.subscription.updateMany({
      where: { id: subscriptionId, status: 'active' },
      data: { status: 'paused' },
    });
  }
}
