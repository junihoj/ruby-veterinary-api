import { Injectable } from '@nestjs/common';
import type {
  TemplateContext,
  TemplateId,
} from '../../notifications/templates/contexts';
import { NotificationsFacadePort } from '../../notifications/application/facades/notifications-facade-port';
import { FormSubmissionAlertRepository } from '../infrastructure/repositories/form-submission-alert.repository';

export type AlertSource = 'appointment_request' | 'intake_submission';

/**
 * Form alert routing (care-coordination.md invariants): every arrived form
 * records a dashboard row and one email row per resolved staff recipient. The
 * email rows stay `queued` until Notifications emits `NotificationDelivered`
 * with status `sent`; this path never claims provider delivery itself.
 *
 * The whole path is post-commit best effort and NEVER rejects: the owner's 201
 * does not depend on alerts or mail.
 */
@Injectable()
export class FormAlertService {
  constructor(
    private readonly alerts: FormSubmissionAlertRepository,
    private readonly notifications: NotificationsFacadePort,
  ) {}

  async raise(input: {
    sourceType: AlertSource;
    sourceId: string;
    templateId: TemplateId;
    subject: string;
    body: string;
  }): Promise<void> {
    try {
      await this.alerts.create({
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        channel: 'admin_dashboard',
        destination: null,
      });

      const recipients = await this.notifications.resolveStaffAlertRecipients();
      const context = this.staffContext(input);

      for (const recipient of recipients) {
        const emailAlert = await this.alerts
          .create({
            sourceType: input.sourceType,
            sourceId: input.sourceId,
            channel: 'email',
            destination: recipient,
          })
          .catch(() => null);
        if (!emailAlert) continue;

        try {
          const delivery = await this.notifications.send({
            templateId: input.templateId,
            to: recipient,
            context,
            eventId: emailAlert.id,
            correlation: {
              type: 'form_submission_alert',
              id: emailAlert.id,
            },
          });
          if (
            delivery.status === 'suppressed' ||
            delivery.status === 'failed' ||
            delivery.status === 'dead'
          ) {
            await this.alerts.markFailed(
              emailAlert.id,
              delivery.lastError ??
                `Email delivery ended in '${delivery.status}'.`,
            );
          }
        } catch (error) {
          // The email row is already persisted; record the dispatch failure
          // without failing the rest of the recipient fan-out.
          await this.alerts
            .markFailed(
              emailAlert.id,
              error instanceof Error ? error.message : 'Email dispatch failed.',
            )
            .catch(() => undefined);
        }
      }
    } catch {
      // Alerts are telemetry, not the transaction — swallow everything so a
      // dashboard/email outage can never fail the owner's submission.
    }
  }

  private staffContext(input: {
    sourceType: AlertSource;
    sourceId: string;
    subject: string;
    body: string;
  }): TemplateContext {
    return {
      subjectLine: input.subject,
      preheader: 'A new form submission needs staff attention.',
      recipientName: 'Front desk team',
      headline: input.subject,
      intro: input.body,
      details: [
        { label: 'Source', value: input.sourceType.replace('_', ' ') },
        { label: 'Reference', value: input.sourceId },
      ],
      closing: 'Open the staff dashboard to review this submission.',
    };
  }
}
