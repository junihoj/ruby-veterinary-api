import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface DataExportRequestRow {
  id: string;
  userId: string;
  status: string;
  objectKey: string | null;
  requestedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  expiresAt: Date | null;
  error: string | null;
}

@Injectable()
export class DataExportRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DataExportRequestRow> {
    return (tx ?? this.prisma).dataExportRequest.create({
      data: { userId, status: 'queued' },
    });
  }

  async findById(id: string): Promise<DataExportRequestRow | null> {
    return this.prisma.dataExportRequest.findUnique({ where: { id } });
  }

  async findActiveForUser(
    userId: string,
  ): Promise<DataExportRequestRow | null> {
    return this.prisma.dataExportRequest.findFirst({
      where: { userId, status: { in: ['queued', 'processing'] } },
      orderBy: { requestedAt: 'desc' },
    });
  }

  async findLatestForUser(
    userId: string,
  ): Promise<DataExportRequestRow | null> {
    return this.prisma.dataExportRequest.findFirst({
      where: { userId },
      orderBy: { requestedAt: 'desc' },
    });
  }

  async markProcessing(id: string, at = new Date()): Promise<boolean> {
    const result = await this.prisma.dataExportRequest.updateMany({
      where: { id, status: 'queued' },
      data: { status: 'processing', startedAt: at, error: null },
    });
    return result.count === 1;
  }

  async markCompleted(
    id: string,
    objectKey: string,
    completedAt: Date,
    expiresAt: Date,
  ): Promise<void> {
    await this.prisma.dataExportRequest.update({
      where: { id },
      data: {
        status: 'completed',
        objectKey,
        completedAt,
        expiresAt,
        error: null,
      },
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.prisma.dataExportRequest.update({
      where: { id },
      data: { status: 'failed', error: error.slice(0, 500) },
    });
  }

  async findExpired(
    now = new Date(),
    limit = 100,
  ): Promise<DataExportRequestRow[]> {
    return this.prisma.dataExportRequest.findMany({
      where: {
        status: 'completed',
        objectKey: { not: null },
        expiresAt: { lte: now },
      },
      orderBy: { expiresAt: 'asc' },
      take: limit,
    });
  }

  async clearObjectKey(id: string): Promise<void> {
    await this.prisma.dataExportRequest.update({
      where: { id },
      data: { objectKey: null },
    });
  }
}
