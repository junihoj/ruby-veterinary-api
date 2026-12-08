export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}

export interface EmailSendResult {
  messageId: string;
}

export type EmailHealthStatus = 'ok' | 'degraded' | 'disabled';

export interface EmailHealth {
  status: EmailHealthStatus;
  configured: boolean;
  message?: string;
}

/**
 * Outbound transactional email port (ADR-0013, M9). Notifications owns the
 * adapter; other contexts request mail through NotificationsFacadePort. The
 * adapter never throws for a degraded readiness probe — callers decide whether
 * a send failure is retryable.
 */
export abstract class EmailPort {
  abstract send(message: EmailMessage): Promise<EmailSendResult>;
  abstract health(): Promise<EmailHealth>;
}
