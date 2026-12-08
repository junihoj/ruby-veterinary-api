import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { NotificationDelivered } from '../../../notifications/application/events/notification-delivered.event';
import { FormSubmissionAlertRepository } from '../../infrastructure/repositories/form-submission-alert.repository';

/**
 * The only path that marks a form-alert email row delivered: Notifications has
 * already received a transport success. Dead/suppressed deliveries flip the
 * row to failed with the recorded error.
 */
@EventsHandler(NotificationDelivered)
export class FormAlertDeliveryHandler implements IEventHandler<NotificationDelivered> {
  constructor(private readonly alerts: FormSubmissionAlertRepository) {}

  async handle(event: NotificationDelivered): Promise<void> {
    const { correlationType, correlationId, status, error } = event.payload;
    if (correlationType !== 'form_submission_alert' || !correlationId) return;
    if (status === 'sent') {
      await this.alerts.markDelivered(correlationId);
      return;
    }
    await this.alerts.markFailed(
      correlationId,
      error ?? `Email delivery ended in '${status}'.`,
    );
  }
}
