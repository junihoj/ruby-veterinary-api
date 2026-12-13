import { IntegrationEvent } from '../../../../shared/integration/integration-event';

export interface StaffInvitedPayload {
  userId: string;
  email: string;
  displayName: string | null;
  invitationUrl: string;
  expiresAt: string;
  invitedBy: string;
}
export class StaffInvited extends IntegrationEvent<StaffInvitedPayload> {
  readonly eventName = 'StaffInvited';
}

export interface StaffInvitationAcceptedPayload {
  userId: string;
  invitationId: string;
}
export class StaffInvitationAccepted extends IntegrationEvent<StaffInvitationAcceptedPayload> {
  readonly eventName = 'StaffInvitationAccepted';
}

export interface StaffRoleGrantedPayload {
  userId: string;
  role: string;
  actorUserId: string;
}
export class StaffRoleGranted extends IntegrationEvent<StaffRoleGrantedPayload> {
  readonly eventName = 'StaffRoleGranted';
}

export interface StaffRoleRevokedPayload {
  userId: string;
  role: string;
  actorUserId: string;
}
export class StaffRoleRevoked extends IntegrationEvent<StaffRoleRevokedPayload> {
  readonly eventName = 'StaffRoleRevoked';
}

export interface StaffDeactivatedPayload {
  userId: string;
  actorUserId: string;
  reason: string | null;
}
export class StaffDeactivated extends IntegrationEvent<StaffDeactivatedPayload> {
  readonly eventName = 'StaffDeactivated';
}

export interface StaffReactivatedPayload {
  userId: string;
  actorUserId: string;
}
export class StaffReactivated extends IntegrationEvent<StaffReactivatedPayload> {
  readonly eventName = 'StaffReactivated';
}
