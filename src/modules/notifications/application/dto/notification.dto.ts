import type { TemplateContext, TemplateId } from '../../templates/contexts';

export interface NotificationCorrelation {
  type: string;
  id: string;
}

export interface SendNotificationInput {
  templateId: TemplateId;
  to: string;
  context: TemplateContext;
  /** Event id used for idempotent event-driven sends. */
  eventId?: string;
  correlation?: NotificationCorrelation;
}

export interface NotificationDeliveryDto {
  id: string;
  templateId: string;
  toAddress: string;
  subject: string;
  status: string;
  attempts: number;
  nextAttemptAt: string;
  providerMessageId: string | null;
  lastError: string | null;
  correlationType: string | null;
  correlationId: string | null;
  eventId: string | null;
  createdAt: string;
  sentAt: string | null;
}

export interface NotificationDeliveryPageDto {
  data: NotificationDeliveryDto[];
  nextCursor: string | null;
}

export interface ListNotificationDeliveriesInput {
  status?: string;
  templateId?: string;
  correlationType?: string;
  correlationId?: string;
  createdFrom?: Date;
  createdTo?: Date;
  cursor?: string;
  limit: number;
}
