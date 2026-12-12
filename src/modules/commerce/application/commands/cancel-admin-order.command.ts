import { CancelAdminOrderDto } from '../dto/commerce.requests.dto';

/** POST /admin/orders/{id}/cancel (M11). */
export class CancelAdminOrderCommand {
  constructor(
    public readonly orderId: string,
    public readonly input: CancelAdminOrderDto,
    public readonly actorUserId: string,
  ) {}
}
