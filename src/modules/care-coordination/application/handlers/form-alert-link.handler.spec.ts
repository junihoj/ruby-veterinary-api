import { AlertRaised } from '../../../notifications/application/events/alert-raised.event';
import { FormAlertLinkHandler } from './form-alert-link.handler';
import type { FormSubmissionAlertRepository } from '../../infrastructure/repositories/form-submission-alert.repository';

const ALERT_ID = '11111111-1111-4111-8111-111111111111';
const SOURCE_ID = '22222222-2222-4222-8222-222222222222';

function makeHandler() {
  const alerts = { linkAlert: jest.fn().mockResolvedValue(1) };
  const handler = new FormAlertLinkHandler(
    alerts as unknown as FormSubmissionAlertRepository,
  );
  return { handler, alerts };
}

describe('FormAlertLinkHandler', () => {
  it('links matching form ledger rows to the persisted alert', async () => {
    const { handler, alerts } = makeHandler();
    await handler.handle(
      new AlertRaised({
        alertId: `alr_${ALERT_ID}`,
        sourceType: 'appointment_request',
        sourceId: SOURCE_ID,
      }),
    );

    expect(alerts.linkAlert).toHaveBeenCalledWith(
      'appointment_request',
      SOURCE_ID,
      ALERT_ID,
    );
  });

  it('ignores self-origin alerts and other sources', async () => {
    const { handler, alerts } = makeHandler();
    await handler.handle(new AlertRaised({ alertId: `alr_${ALERT_ID}` }));
    await handler.handle(
      new AlertRaised({
        alertId: `alr_${ALERT_ID}`,
        sourceType: 'payment',
        sourceId: SOURCE_ID,
      }),
    );
    expect(alerts.linkAlert).not.toHaveBeenCalled();
  });
});
