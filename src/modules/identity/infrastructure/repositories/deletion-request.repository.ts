import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface DeletionRequestRow {
  id: string;
  userId: string;
  status: string;
  requestedAt: Date;
  processedAt: Date | null;
}

@Injectable()
export class DeletionRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByUserId(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DeletionRequestRow | null> {
    return (tx ?? this.prisma).deletionRequest.findUnique({
      where: { userId },
    });
  }

  async createIfAbsent(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DeletionRequestRow> {
    const db = tx ?? this.prisma;
    const existing = await db.deletionRequest.findUnique({
      where: { userId },
    });
    if (existing) return existing;
    try {
      return await db.deletionRequest.create({
        data: { userId, status: 'requested' },
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        const raced = await db.deletionRequest.findUnique({
          where: { userId },
        });
        if (raced) return raced;
      }
      throw error;
    }
  }
}
