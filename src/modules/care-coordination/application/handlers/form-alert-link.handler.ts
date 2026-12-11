import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { AlertRaised } from '../../../notifications/application/events/alert-raised.event';
import { FormSubmissionAlertRepository } from '../../infrastructure/repositories/form-submission-alert.repository';

const FORM_SOURCES = new Set([
  'appointment_request',
  'intake_submission',
  'history_upload',
]);

/**
 * Links `intake.form_submission_alerts` email ledger rows to the Operations
 * alert that was just persisted. Runs through the outbox retry path and is
 * idempotent (the repository only fills null `alert_id`s).
 */
@EventsHandler(AlertRaised)
export class FormAlertLinkHandler implements IEventHandler<AlertRaised> {
  constructor(private readonly alerts: FormSubmissionAlertRepository) {}

  async handle(event: AlertRaised): Promise<void> {
    const { alertId, sourceType, sourceId } = event.payload;
    if (!alertId || !sourceType || !sourceId) return;
    if (!FORM_SOURCES.has(sourceType)) return;
    if (!PrefixedId.isEntity(alertId, 'alert')) return;

    const uuid = PrefixedId.toUuid(alertId);
    await this.alerts.linkAlert(sourceType, sourceId, uuid);
  }
}
