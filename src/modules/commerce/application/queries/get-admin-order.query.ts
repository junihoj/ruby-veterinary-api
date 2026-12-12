/** GET /admin/orders/{id} — full staff detail (M11). */
export class GetAdminOrderQuery {
  constructor(public readonly orderId: string) {}
}
