/** GET /admin/fulfilments — staff queue (M11). */
export class ListFulfilmentsQuery {
  constructor(
    public readonly filters: {
      status?: string;
      method?: string;
      orderStatus?: string;
    },
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}
