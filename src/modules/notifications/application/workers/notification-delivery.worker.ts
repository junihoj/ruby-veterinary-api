import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import {
  NOTIFICATION_DELIVERY_JOB,
  NotificationsService,
  SWEEP_INTERVAL_MS,
} from '../services/notifications.service';

/**
 * pg-boss consumer plus a low-frequency sweeper for due rows and expired
 * sending leases. The sweeper is safe across instances because enqueue uses a
 * per-delivery singleton key.
 */
@Injectable()
export class NotificationDeliveryWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationDeliveryWorker.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobsPort,
    private readonly notifications: NotificationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work<{ deliveryId: string }>(
      NOTIFICATION_DELIVERY_JOB,
      async (data) => {
        await this.notifications.processDelivery(data.deliveryId);
      },
    );
    this.timer = setInterval(() => {
      void this.notifications.sweep().catch((error: unknown) => {
        this.logger.error('Notification delivery sweep failed', error);
      });
    }, SWEEP_INTERVAL_MS);
    this.timer.unref?.();
    void this.notifications.sweep().catch((error: unknown) => {
      this.logger.error('Initial notification delivery sweep failed', error);
    });
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
