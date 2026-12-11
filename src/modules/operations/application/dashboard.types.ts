export interface DashboardAlertCounts {
  info: number;
  warning: number;
  critical: number;
  total: number;
}

export interface DashboardIntakeCounts {
  newAppointmentRequests: number;
  intakeAwaitingTriage: number;
  newHistoryUploads: number;
}

export interface DashboardPharmacyCounts {
  pending: number;
  queried: number;
  oldestPendingAgeSeconds: number | null;
}

export interface DashboardOrderCounts {
  awaitingPrescription: number;
  awaitingPayment: number;
  awaitingFulfilment: number;
}

export interface DashboardInventoryCounts {
  lowStock: number;
}

export interface DashboardInboxCounts {
  activeHandoffs: number;
  unclaimedHandoffs: number;
}

export interface DashboardNotificationCounts {
  failuresLast24h: number;
}

export interface DashboardNewsletterCounts {
  pending: number;
  confirmed: number;
}

export interface DashboardDto {
  alerts: DashboardAlertCounts;
  intake: DashboardIntakeCounts;
  pharmacy: DashboardPharmacyCounts;
  orders: DashboardOrderCounts;
  inventory: DashboardInventoryCounts;
  inbox: DashboardInboxCounts;
  notifications: DashboardNotificationCounts;
  newsletter: DashboardNewsletterCounts;
  generatedAt: string;
  cacheTtlSeconds: number;
}

export interface DashboardResult {
  dashboard: DashboardDto;
  cached: boolean;
}
