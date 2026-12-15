import { IntegrationEvent } from '../../../../shared/integration/integration-event';

/** M14 account lifecycle and verification events. */
export interface ClientRegisteredPayload {
  userId: string;
}
export class ClientRegistered extends IntegrationEvent<ClientRegisteredPayload> {
  readonly eventName = 'ClientRegistered';
}

export interface ClientEmailVerifiedPayload {
  userId: string;
}
export class ClientEmailVerified extends IntegrationEvent<ClientEmailVerifiedPayload> {
  readonly eventName = 'ClientEmailVerified';
}

export interface EmailVerificationRequestedPayload {
  userId: string;
  verificationUrl: string;
  expiresAt: string;
}
export class EmailVerificationRequested extends IntegrationEvent<EmailVerificationRequestedPayload> {
  readonly eventName = 'EmailVerificationRequested';
}

export interface PasswordResetRequestedPayload {
  userId: string;
  resetUrl: string;
  expiresAt: string;
}
export class PasswordResetRequested extends IntegrationEvent<PasswordResetRequestedPayload> {
  readonly eventName = 'PasswordResetRequested';
}

export interface PasswordChangedPayload {
  userId: string;
}
export class PasswordChanged extends IntegrationEvent<PasswordChangedPayload> {
  readonly eventName = 'PasswordChanged';
}

export interface DataExportReadyPayload {
  userId: string;
  requestId: string;
  downloadUrl: string;
  expiresAt: string;
}
export class DataExportReady extends IntegrationEvent<DataExportReadyPayload> {
  readonly eventName = 'DataExportReady';
}

export interface AccountDeletionRequestedPayload {
  userId: string;
  requestId: string;
}
export class AccountDeletionRequested extends IntegrationEvent<AccountDeletionRequestedPayload> {
  readonly eventName = 'AccountDeletionRequested';
}
