import type { ListAlertsInput } from '../alert.types';

export class ListAlertsQuery {
  constructor(
    public readonly limit: number,
    public readonly cursor?: string,
    public readonly status?: string,
    public readonly type?: string,
    public readonly severity?: string,
    public readonly from?: Date,
    public readonly to?: Date,
  ) {}

  toInput(): ListAlertsInput {
    return {
      limit: this.limit,
      ...(this.cursor ? { cursor: this.cursor } : {}),
      ...(this.status ? { status: this.status } : {}),
      ...(this.type ? { type: this.type } : {}),
      ...(this.severity ? { severity: this.severity } : {}),
      ...(this.from ? { from: this.from } : {}),
      ...(this.to ? { to: this.to } : {}),
    };
  }
}
