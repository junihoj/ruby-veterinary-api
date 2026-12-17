export type AlertSeverity = 'info' | 'warning' | 'critical';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';

export type AlertType =
  | 'form_appointment_request'
  | 'form_intake_submission'
  | 'form_history_upload'
  | 'bot_emergency'
  | 'bot_private_data'
  | 'bot_handoff'
  | 'payment_failed'
  | 'payment_webhook_rejected'
  | 'pharmacy_sla_breach'
  | 'low_stock'
  | 'notification_dead'
  | 'outbox_dead'
  | 'subscription_renewal_failed'
  | 'ai_provider_unavailable';

export interface AlertDto {
  id: string;
  type: string;
  severity: string;
  status: string;
  title: string;
  summary: string;
  sourceType: string;
  sourceId: string;
  payload?: unknown;
  repeatCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
}

export interface AlertPageDto {
  data: AlertDto[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ListAlertsInput {
  limit: number;
  cursor?: string;
  status?: string;
  type?: string;
  severity?: string;
  from?: Date;
  to?: Date;
}

export interface RaiseAlertInput {
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  summary: string;
  sourceType: string;
  sourceId: string;
  dedupeKey: string;
  payload?: Record<string, unknown>;
  eventId?: string;
}

export interface RaiseAlertResult {
  alert: AlertDto;
  repeated: boolean;
}

const SEVERITY_RANK: Record<string, number> = {
  info: 0,
  warning: 1,
  critical: 2,
};

/** Repeats only escalate severity upward; they never downgrade it. */
export function escalateSeverity(
  current: string,
  incoming: AlertSeverity,
): AlertSeverity {
  const currentRank = SEVERITY_RANK[current] ?? 0;
  const incomingRank = SEVERITY_RANK[incoming] ?? 0;
  return incomingRank > currentRank ? incoming : (current as AlertSeverity);
}
