import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { Observable, catchError, from, mergeMap, throwError } from 'rxjs';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { AuditLogService } from '../../modules/operations/application/audit-log.service';
import { PrefixedId } from '../kernel/domain/prefixed-id';
import { AUDITED_KEY, type AuditedMetadata } from './audited.decorator';
import type { AuthUser } from './decorators';

const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

type AuditedRequest = Request & {
  user?: AuthUser;
  requestId?: string;
  params?: Record<string, string | undefined>;
  route?: { path?: string };
};

/**
 * Records every successful or failed staff write in operations.audit_log.
 * Request bodies are never stored: the response snapshot (or the error
 * envelope) is the audit payload, redacted by AuditLogService. Auditing is
 * best effort — a logging failure must not change the business response.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly audit: AuditLogService,
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const req = context.switchToHttp().getRequest<AuditedRequest>();
    const res = context
      .switchToHttp()
      .getResponse<Response & { locals?: Record<string, unknown> }>();
    const user = req.user;
    if (!user || user.kind !== 'staff') {
      return next.handle();
    }

    const metadata = this.reflector.getAllAndOverride<AuditedMetadata>(
      AUDITED_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!WRITE_METHODS.has(req.method) && !metadata) {
      return next.handle();
    }

    const actorUserId = PrefixedId.tryAnyToUuid(user.id);
    if (!actorUserId) return next.handle();
    const descriptor = this.describe(req, metadata);

    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        await this.recordSafely(
          req,
          res,
          user,
          actorUserId,
          descriptor,
          body,
          null,
        );
        return body;
      }),
      catchError((error: unknown) =>
        from(
          this.recordSafely(
            req,
            res,
            user,
            actorUserId,
            descriptor,
            null,
            error,
          ),
        ).pipe(mergeMap(() => throwError(() => error))),
      ),
    );
  }

  private async recordSafely(
    req: AuditedRequest,
    res: Response & { locals?: Record<string, unknown> },
    user: AuthUser,
    actorUserId: string,
    descriptor: {
      action: string;
      entityType: string;
      entityIdParam?: string;
    },
    body: unknown,
    error: unknown,
  ): Promise<void> {
    try {
      const locals = res.locals as Record<string, unknown> | undefined;
      const auditLocals: unknown = locals?.audit;
      const payload: unknown = auditLocals !== undefined ? auditLocals : body;
      const entityId =
        this.findEntityId(req, body, descriptor.entityIdParam) ??
        (auditLocals !== undefined ? randomUUID() : null);
      if (!entityId) return;

      await this.audit.record({
        actorUserId,
        actorRole: user.roles[0] ?? null,
        action: descriptor.action,
        entityType: descriptor.entityType,
        entityId,
        before: null,
        after:
          error === null
            ? payload
            : {
                outcome: 'failure',
                error: this.describeError(error),
              },
        requestId: req.requestId ?? null,
        ipHash: this.hashIp(req),
      });
    } catch (err) {
      this.logger.warn(
        `Audit write failed for ${descriptor.action}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  private describe(
    req: AuditedRequest,
    metadata: AuditedMetadata | undefined,
  ): { action: string; entityType: string; entityIdParam?: string } {
    if (metadata) {
      return {
        action: metadata.action,
        entityType: metadata.entityType,
        ...(metadata.entityIdParam
          ? { entityIdParam: metadata.entityIdParam }
          : {}),
      };
    }

    const route = req.route as { path?: string } | undefined;
    const path = `${req.baseUrl ?? ''}${route?.path ?? req.path ?? ''}`
      .replace(/^\/api\/v1/, '')
      .split('/')
      .filter((segment) => segment.length > 0 && !segment.startsWith(':'));

    const entityType =
      path.find((segment) => segment !== 'admin') ?? 'operation';
    const tail = [...path]
      .reverse()
      .find((segment) => segment !== 'admin' && segment !== entityType);
    return {
      action: `${entityType}.${tail ?? req.method.toLowerCase()}`,
      entityType,
    };
  }

  private findEntityId(
    req: AuditedRequest,
    body: unknown,
    entityIdParam?: string,
  ): string | null {
    const params = req.params ?? {};
    const keys = [
      ...(entityIdParam ? [entityIdParam] : []),
      'id',
      ...Object.keys(params).filter((k) => k.endsWith('Id')),
    ];
    for (const key of keys) {
      const value = params[key];
      if (!value) continue;
      const uuid = PrefixedId.tryAnyToUuid(value);
      if (uuid) return uuid;
    }

    const fromBody = this.collectId(body);
    return fromBody ? PrefixedId.tryAnyToUuid(fromBody) : null;
  }

  private collectId(value: unknown, depth = 0): string | null {
    if (depth > 4 || value === null || typeof value !== 'object') return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = this.collectId(item, depth + 1);
        if (found) return found;
      }
      return null;
    }

    const record = value as Record<string, unknown>;
    for (const [key, item] of Object.entries(record)) {
      if (
        typeof item === 'string' &&
        (key === 'id' || key.endsWith('Id') || key.endsWith('Ids'))
      ) {
        if (key.endsWith('Ids')) continue;
        return item;
      }
    }
    for (const item of Object.values(record)) {
      const found = this.collectId(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  private describeError(error: unknown): { status: number; code: string } {
    if (error instanceof HttpException) {
      const response = error.getResponse();
      const code =
        response !== null &&
        typeof response === 'object' &&
        'code' in response &&
        typeof (response as { code?: unknown }).code === 'string'
          ? (response as { code: string }).code
          : error.name;
      return { status: error.getStatus(), code };
    }
    return { status: 500, code: 'INTERNAL_ERROR' };
  }

  private hashIp(req: AuditedRequest): string | null {
    const ip = req.ip;
    if (!ip) return null;
    return createHash('sha256')
      .update(`${this.config.jwtAccessSecret}:${ip}`)
      .digest('hex');
  }
}
