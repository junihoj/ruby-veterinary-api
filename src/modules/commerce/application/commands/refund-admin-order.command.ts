import { RefundAdminOrderDto } from '../dto/commerce.requests.dto';

/** POST /admin/orders/{id}/refunds (M11 — Idempotency-Key required). */
export class RefundAdminOrderCommand {
  constructor(
    public readonly orderId: string,
    public readonly input: RefundAdminOrderDto,
    public readonly actorUserId: string,
    public readonly idempotencyKey: string | null,
  ) {}
}
