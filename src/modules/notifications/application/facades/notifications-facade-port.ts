import type {
  ListNotificationDeliveriesInput,
  NotificationDeliveryDto,
  NotificationDeliveryPageDto,
  SendNotificationInput,
} from '../dto/notification.dto';

/**
 * Public API of the Notifications context (ADR-0010). Other contexts depend
 * only on this abstract port, bound to the concrete facade with `useExisting`.
 * Care Coordination uses send/resolveStaffAlertRecipients; Publishing uses
 * suppressMarketing; Operations/admin uses list/retry.
 */
export abstract class NotificationsFacadePort {
  abstract send(input: SendNotificationInput): Promise<NotificationDeliveryDto>;
  abstract resolveStaffAlertRecipients(): Promise<string[]>;
  abstract suppressMarketing(address: string, reason: string): Promise<void>;
  abstract listDeliveries(
    input: ListNotificationDeliveriesInput,
  ): Promise<NotificationDeliveryPageDto>;
  abstract retryDelivery(
    deliveryId: string,
  ): Promise<NotificationDeliveryDto | null>;
  abstract countFailuresSince(since: Date): Promise<number>;
}
