export interface AuditLogEntryDto {
  id: string;
  actorUserId: string | null;
  actorRoles?: string[];
  action: string;
  entityType: string;
  entityId: string | null;
  requestId?: string | null;
  ipHash?: string | null;
  diff?: unknown;
  createdAt: string;
}

export interface AuditLogPageDto {
  data: AuditLogEntryDto[];
  nextCursor: string | null;
  hasMore: boolean;
}
