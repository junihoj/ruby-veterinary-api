import {
  AcceptStaffInvitationDto,
  CreateStaffAccountDto,
  UpdateStaffAccountDto,
  UpdateStaffRolesDto,
} from '../dto/staff-account.dto';

export class CreateStaffAccountCommand {
  constructor(
    public readonly input: CreateStaffAccountDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateStaffAccountCommand {
  constructor(
    public readonly userId: string,
    public readonly input: UpdateStaffAccountDto,
    public readonly actorUserId: string,
  ) {}
}

export class UpdateStaffRolesCommand {
  constructor(
    public readonly userId: string,
    public readonly input: UpdateStaffRolesDto,
    public readonly actorUserId: string,
  ) {}
}

export class DeactivateStaffAccountCommand {
  constructor(
    public readonly userId: string,
    public readonly reason: string | null,
    public readonly actorUserId: string,
  ) {}
}

export class ReactivateStaffAccountCommand {
  constructor(
    public readonly userId: string,
    public readonly actorUserId: string,
  ) {}
}

export class ResendStaffInvitationCommand {
  constructor(
    public readonly userId: string,
    public readonly actorUserId: string,
  ) {}
}

export class AcceptStaffInvitationCommand {
  constructor(public readonly input: AcceptStaffInvitationDto) {}
}

export class ListStaffAccountsQuery {
  constructor(
    public readonly filters: { status?: string; role?: string; q?: string },
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}

export class GetStaffAccountQuery {
  constructor(public readonly userId: string) {}
}
