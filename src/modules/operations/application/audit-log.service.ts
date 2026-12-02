import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { APP_CONFIG, type AppConfig } from '../../../config/config.types';
import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import { AuditLogEntryDto, AuditLogPageDto } from './dto/audit-log.dto';
import {
  AuditLogFilters,
  AuditLogRepository,
} from '../infrastructure/repositories/audit-log.repository';

export interface AuditRecordInput {
  actorUserId: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
  ipHash?: string | null;
}

export interface ListAuditLogInput extends AuditLogFilters {
  limit: number;
  cursor?: string;
}

const SENSITIVE_KEY =
  /password|passwd|secret|token|authorization|cookie|card|cvv|cvc|api[_-]?key/i;

/**
 * Platform-wide audit trail. The interceptor is responsible for deciding what
 * is auditable; this service owns redaction and the size cap so no request
 * secret or oversized payload reaches the append-only table.
 */
@Injectable()
export class AuditLogService {
  constructor(
    private readonly logs: AuditLogRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async record(input: AuditRecordInput): Promise<void> {
    await this.logs.create({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeJson: this.toJson(input.before),
      afterJson: this.toJson(input.after),
      requestId: input.requestId ?? null,
      ipHash: input.ipHash ?? null,
    });
  }

  async list(input: ListAuditLogInput): Promise<AuditLogPageDto> {
    const rows = await this.logs.list(input.limit, input.cursor, input);
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const last = page[page.length - 1];

    return {
      data: page.map((row) => this.toDto(row)),
      nextCursor:
        hasMore && last ? PrefixedId.format('auditLog', last.id) : null,
      hasMore,
    };
  }

  private toDto(row: {
    id: string;
    actorUserId: string;
    actorRole: string | null;
    action: string;
    entityType: string;
    entityId: string;
    beforeJson: Prisma.JsonValue | null;
    afterJson: Prisma.JsonValue | null;
    requestId: string | null;
    ipHash: string | null;
    createdAt: Date;
  }): AuditLogEntryDto {
    const diff =
      row.beforeJson !== null && row.afterJson !== null
        ? { before: row.beforeJson, after: row.afterJson }
        : (row.afterJson ?? row.beforeJson ?? undefined);

    return {
      id: PrefixedId.format('auditLog', row.id),
      actorUserId: PrefixedId.format('user', row.actorUserId),
      ...(row.actorRole ? { actorRoles: [row.actorRole] } : {}),
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      requestId: row.requestId,
      ipHash: row.ipHash,
      ...(diff !== undefined ? { diff } : {}),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toJson(value: unknown): Prisma.InputJsonValue | null {
    if (value === undefined || value === null) return null;
    const redacted = redact(value);
    const text = JSON.stringify(redacted);
    if (text === undefined) return null;
    if (Buffer.byteLength(text, 'utf8') <= this.config.auditMaxDiffBytes) {
      return redacted as Prisma.InputJsonValue;
    }
    return {
      truncated: true,
      bytes: Buffer.byteLength(text, 'utf8'),
      preview: text.slice(0, this.config.auditMaxDiffBytes),
    };
  }
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[depth-limit]';
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return '[buffer]';
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value === null || typeof value !== 'object') return value;

  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEY.test(key)
      ? '[redacted]'
      : redact(item, depth + 1);
  }
  return output;
}
