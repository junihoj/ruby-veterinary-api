/** GET /admin/orders — staff filters + cursor pagination (M11). */
export class ListAdminOrdersQuery {
  constructor(
    public readonly filters: {
      status?: string;
      fulfilmentStatus?: string;
      method?: string;
      paymentStatus?: string;
      userId?: string;
      hasRx?: boolean;
      hasRefunds?: boolean;
      from?: string;
      to?: string;
    },
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}
