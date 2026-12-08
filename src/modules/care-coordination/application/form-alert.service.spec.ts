import { FormAlertService } from './form-alert.service';
import { FormSubmissionAlertRepository } from '../infrastructure/repositories/form-submission-alert.repository';
import { NotificationsFacadePort } from '../../notifications/application/facades/notifications-facade-port';

function buildService(
  alerts: FormSubmissionAlertRepository,
  notifications: NotificationsFacadePort,
): FormAlertService {
  return new FormAlertService(alerts, notifications);
}

function facade(overrides: {
  recipients?: string[];
  send?: jest.Mock;
}): NotificationsFacadePort {
  return {
    resolveStaffAlertRecipients: jest
      .fn()
      .mockResolvedValue(overrides.recipients ?? ['frontdesk@example.com']),
    send: overrides.send ?? jest.fn().mockResolvedValue({ status: 'queued' }),
  } as unknown as NotificationsFacadePort;
}

describe('FormAlertService', () => {
  it('writes a dashboard row plus per-recipient queued email rows', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'alert-dashboard' })
      .mockResolvedValueOnce({ id: 'alert-email' });
    const markDelivered = jest.fn();
    const markFailed = jest.fn();
    const alerts = {
      create,
      markDelivered,
      markFailed,
    } as unknown as FormSubmissionAlertRepository;
    const send = jest.fn().mockResolvedValue({ status: 'queued' });
    const service = buildService(alerts, facade({ send }));

    await service.raise({
      sourceType: 'appointment_request',
      sourceId: 'apt-1',
      templateId: 'appointment-request-staff-alert',
      subject: 'Appointment request: Biscuit (urgent)',
      body: 'Mabel',
    });

    expect(create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        channel: 'admin_dashboard',
        destination: null,
      }),
    );
    expect(create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        channel: 'email',
        destination: 'frontdesk@example.com',
      }),
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        templateId: 'appointment-request-staff-alert',
        to: 'frontdesk@example.com',
        eventId: 'alert-email',
        correlation: { type: 'form_submission_alert', id: 'alert-email' },
      }),
    );
    // Delivery is proven only by NotificationDelivered, never by dispatch.
    expect(markDelivered).not.toHaveBeenCalled();
    expect(markFailed).not.toHaveBeenCalled();
  });

  it('creates one email row per resolved recipient', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'dashboard' })
      .mockResolvedValueOnce({ id: 'email-1' })
      .mockResolvedValueOnce({ id: 'email-2' });
    const send = jest.fn().mockResolvedValue({ status: 'queued' });
    const alerts = {
      create,
      markDelivered: jest.fn(),
      markFailed: jest.fn(),
    } as unknown as FormSubmissionAlertRepository;
    const service = buildService(
      alerts,
      facade({ recipients: ['a@example.com', 'b@example.com'], send }),
    );

    await service.raise({
      sourceType: 'intake_submission',
      sourceId: 'int-1',
      templateId: 'intake-staff-alert',
      subject: 'New intake',
      body: 'Details',
    });

    expect(send).toHaveBeenCalledTimes(2);
    const calls = send.mock.calls as unknown[][];
    expect(calls.map(([input]) => (input as { to: string }).to)).toEqual([
      'a@example.com',
      'b@example.com',
    ]);
  });

  it('marks the email row failed when dispatch throws, and still resolves', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'alert-dashboard' })
      .mockResolvedValueOnce({ id: 'alert-email' });
    const markDelivered = jest.fn();
    const markFailed = jest.fn();
    const alerts = {
      create,
      markDelivered,
      markFailed,
    } as unknown as FormSubmissionAlertRepository;
    const send = jest.fn().mockRejectedValue(new Error('smtp down'));
    const service = buildService(alerts, facade({ send }));

    await expect(
      service.raise({
        sourceType: 'intake_submission',
        sourceId: 'int-1',
        templateId: 'intake-staff-alert',
        subject: 's',
        body: 'b',
      }),
    ).resolves.toBeUndefined();

    expect(markFailed).toHaveBeenCalledWith('alert-email', 'smtp down');
    expect(markDelivered).not.toHaveBeenCalled();
  });

  it('marks the email row failed when dispatch returns a terminal failure', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'alert-dashboard' })
      .mockResolvedValueOnce({ id: 'alert-email' });
    const markFailed = jest.fn();
    const alerts = {
      create,
      markDelivered: jest.fn(),
      markFailed,
    } as unknown as FormSubmissionAlertRepository;
    const send = jest.fn().mockResolvedValue({
      status: 'failed',
      lastError: 'bad template context',
    });
    const service = buildService(alerts, facade({ send }));

    await service.raise({
      sourceType: 'intake_submission',
      sourceId: 'int-1',
      templateId: 'intake-staff-alert',
      subject: 's',
      body: 'b',
    });

    expect(markFailed).toHaveBeenCalledWith(
      'alert-email',
      'bad template context',
    );
  });

  it('swallows alert-row failures so the owner request never fails', async () => {
    const create = jest.fn().mockRejectedValue(new Error('db down'));
    const alerts = {
      create,
      markDelivered: jest.fn(),
      markFailed: jest.fn(),
    } as unknown as FormSubmissionAlertRepository;
    const service = buildService(alerts, facade({}));

    await expect(
      service.raise({
        sourceType: 'appointment_request',
        sourceId: 'apt-1',
        templateId: 'appointment-request-staff-alert',
        subject: 's',
        body: 'b',
      }),
    ).resolves.toBeUndefined();
  });
});
