import { Injectable } from '@nestjs/common';
import { NotificationsFacadePort } from './notifications-facade-port';
import {
  ListNotificationDeliveriesInput,
  NotificationDeliveryDto,
  NotificationDeliveryPageDto,
  SendNotificationInput,
} from '../dto/notification.dto';
import { NotificationsService } from '../services/notifications.service';

/** Thin facade over the Notifications application service. */
@Injectable()
export class NotificationsFacade extends NotificationsFacadePort {
  constructor(private readonly notifications: NotificationsService) {
    super();
  }

  send(input: SendNotificationInput): Promise<NotificationDeliveryDto> {
    return this.notifications.send(input);
  }

  resolveStaffAlertRecipients(): Promise<string[]> {
    return this.notifications.resolveStaffAlertRecipients();
  }

  suppressMarketing(address: string, reason: string): Promise<void> {
    return this.notifications.suppressMarketing(address, reason);
  }

  listDeliveries(
    input: ListNotificationDeliveriesInput,
  ): Promise<NotificationDeliveryPageDto> {
    return this.notifications.list(input);
  }

  retryDelivery(deliveryId: string): Promise<NotificationDeliveryDto | null> {
    return this.notifications.retry(deliveryId);
  }

  countFailuresSince(since: Date): Promise<number> {
    return this.notifications.countFailuresSince(since);
  }
}
