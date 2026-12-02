export class ListAuditLogQuery {
  constructor(
    public readonly limit: number,
    public readonly cursor?: string,
    public readonly actorUserId?: string,
    public readonly action?: string,
    public readonly entityType?: string,
    public readonly entityId?: string,
    public readonly from?: Date,
    public readonly to?: Date,
  ) {}
}
