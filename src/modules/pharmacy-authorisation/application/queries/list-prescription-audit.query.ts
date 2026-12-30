export class ListPrescriptionAuditQuery {
  constructor(
    readonly id: string,
    readonly limit: number,
    readonly cursor: string | null,
  ) {}
}
