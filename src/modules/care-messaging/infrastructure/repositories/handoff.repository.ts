import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import type { HandoffSession } from '../../../../generated/prisma/client';

@Injectable()
export class HandoffRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createRequested(
    conversationId: string,
    provider: string,
    reason: string,
  ): Promise<HandoffSession> {
    return this.prisma.handoffSession.create({
      data: {
        conversationId,
        provider,
        requestedReason: reason,
        requestedAt: new Date(),
        status: 'requested',
      },
    });
  }

  async findOpen(
    conversationId: string,
    provider: string,
  ): Promise<HandoffSession | null> {
    return this.prisma.handoffSession.findFirst({
      where: {
        conversationId,
        provider,
        status: { in: ['requested', 'claimed'] },
      },
      orderBy: { requestedAt: 'desc' },
    });
  }

  /** Provider-neutral open handoff (shared inbox handlers). */
  async findOpenForConversation(
    conversationId: string,
  ): Promise<HandoffSession | null> {
    return this.prisma.handoffSession.findFirst({
      where: {
        conversationId,
        status: { in: ['requested', 'claimed'] },
      },
      orderBy: { requestedAt: 'desc' },
    });
  }

  async findById(id: string): Promise<HandoffSession | null> {
    return this.prisma.handoffSession.findUnique({ where: { id } });
  }

  async attachThread(id: string, providerThreadId: string): Promise<void> {
    await this.prisma.handoffSession.update({
      where: { id },
      data: { providerThreadId },
    });
  }

  async claim(id: string, claimedBy: string): Promise<boolean> {
    const result = await this.prisma.handoffSession.updateMany({
      where: { id, status: 'requested' },
      data: { status: 'claimed', claimedBy, claimedAt: new Date() },
    });
    return result.count === 1;
  }

  /**
   * First-claim-wins for provider-native staff (Telegram): `claimed_by` is a
   * cross-schema app-user UUID, so the external identity lives in provider
   * thread metadata instead.
   */
  async claimByProvider(id: string): Promise<boolean> {
    const result = await this.prisma.handoffSession.updateMany({
      where: { id, status: 'requested' },
      data: { status: 'claimed', claimedAt: new Date() },
    });
    return result.count === 1;
  }

  /** Release a claimed handoff back to the waiting queue. */
  async release(id: string): Promise<boolean> {
    const result = await this.prisma.handoffSession.updateMany({
      where: { id, status: 'claimed' },
      data: { status: 'requested', claimedBy: null, claimedAt: null },
    });
    return result.count === 1;
  }

  async resolve(id: string, reason: string): Promise<void> {
    const now = new Date();
    await this.prisma.handoffSession.update({
      where: { id },
      data: {
        status: 'resolved',
        resolvedAt: now,
        closedAt: now,
        closedReason: reason,
      },
    });
  }

  async findByThreadId(
    provider: string,
    providerThreadId: string,
  ): Promise<HandoffSession | null> {
    return this.prisma.handoffSession.findFirst({
      where: { provider, providerThreadId },
      orderBy: { requestedAt: 'desc' },
    });
  }

  /** Dashboard counts: open (requested + claimed) and unclaimed (requested). */
  async countOpen(): Promise<{ active: number; unclaimed: number }> {
    const [active, unclaimed] = await Promise.all([
      this.prisma.handoffSession.count({
        where: { status: { in: ['requested', 'claimed'] } },
      }),
      this.prisma.handoffSession.count({ where: { status: 'requested' } }),
    ]);
    return { active, unclaimed };
  }
}
