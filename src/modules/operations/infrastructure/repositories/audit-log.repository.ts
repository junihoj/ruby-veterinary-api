import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';

export interface AuditLogCreateInput {
  actorUserId: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: Prisma.InputJsonValue | null;
  afterJson: Prisma.InputJsonValue | null;
  requestId: string | null;
  ipHash: string | null;
}

export interface AuditLogFilters {
  actorUserId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: Date;
  to?: Date;
}

/**
 * operations.audit_log persistence. Append-only: the database trigger rejects
 * UPDATE/DELETE, so this repository deliberately exposes no mutators.
 */
@Injectable()
export class AuditLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: AuditLogCreateInput) {
    return this.prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        beforeJson: input.beforeJson ?? undefined,
        afterJson: input.afterJson ?? undefined,
        requestId: input.requestId,
        ipHash: input.ipHash,
      },
    });
  }

  async list(
    limit: number,
    cursor: string | undefined,
    filters: AuditLogFilters,
  ) {
    return this.prisma.auditLog.findMany({
      where: {
        ...(filters.actorUserId ? { actorUserId: filters.actorUserId } : {}),
        ...(filters.action ? { action: filters.action } : {}),
        ...(filters.entityType ? { entityType: filters.entityType } : {}),
        ...(filters.entityId ? { entityId: filters.entityId } : {}),
        ...(filters.from || filters.to
          ? {
              createdAt: {
                ...(filters.from ? { gte: filters.from } : {}),
                ...(filters.to ? { lte: filters.to } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }
}
