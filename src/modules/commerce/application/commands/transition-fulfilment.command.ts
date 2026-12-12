import { FulfilmentTransitionDto } from '../dto/commerce.requests.dto';

/** POST /admin/fulfilments/{id}/transitions (M11). */
export class TransitionFulfilmentCommand {
  constructor(
    public readonly fulfilmentId: string,
    public readonly input: FulfilmentTransitionDto,
    public readonly actorUserId: string,
  ) {}
}
