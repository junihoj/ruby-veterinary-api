import { NotificationDelivered } from '../../../notifications/application/events/notification-delivered.event';
import type { FormSubmissionAlertRepository } from '../../infrastructure/repositories/form-submission-alert.repository';
import { FormAlertDeliveryHandler } from './form-alert-delivery.handler';

function event(
  overrides: Partial<NotificationDelivered['payload']> = {},
): NotificationDelivered {
  return new NotificationDelivered({
    deliveryId: 'dlv_00000000-0000-4000-8000-000000000001',
    templateId: 'appointment-request-staff-alert',
    toAddress: 'frontdesk@example.com',
    status: 'sent',
    providerMessageId: 'message-1',
    correlationType: 'form_submission_alert',
    correlationId: 'alert-1',
    error: null,
    ...overrides,
  });
}

function handler() {
  const alerts = {
    markDelivered: jest.fn().mockResolvedValue(undefined),
    markFailed: jest.fn().mockResolvedValue(undefined),
  };
  return {
    alerts,
    subject: new FormAlertDeliveryHandler(
      alerts as unknown as FormSubmissionAlertRepository,
    ),
  };
}

describe('FormAlertDeliveryHandler', () => {
  it('marks the matching form-alert email row delivered only after a sent status', async () => {
    const { alerts, subject } = handler();
    await subject.handle(event());
    expect(alerts.markDelivered).toHaveBeenCalledWith('alert-1');
    expect(alerts.markFailed).not.toHaveBeenCalled();
  });

  it('marks the row failed for dead or suppressed deliveries', async () => {
    const { alerts, subject } = handler();
    await subject.handle(
      event({ status: 'dead', error: 'smtp permanently rejected' }),
    );
    expect(alerts.markFailed).toHaveBeenCalledWith(
      'alert-1',
      'smtp permanently rejected',
    );
    expect(alerts.markDelivered).not.toHaveBeenCalled();
  });

  it('ignores deliveries that are not form-alert emails', async () => {
    const { alerts, subject } = handler();
    await subject.handle(
      event({ correlationType: 'other', correlationId: null }),
    );
    expect(alerts.markDelivered).not.toHaveBeenCalled();
    expect(alerts.markFailed).not.toHaveBeenCalled();
  });
});
