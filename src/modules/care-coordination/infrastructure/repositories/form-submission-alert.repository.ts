import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/**
 * intake.form_submission_alerts persistence — the email-delivery ledger for
 * arrived forms (care-coordination.md: alert rows are written after the
 * submission commits; an alert failure never fails the owner's request). The
 * dashboard row moved to `operations.alerts` in M10; `alert_id` links every
 * ledger row to that alert.
 */
@Injectable()
export class FormSubmissionAlertRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    sourceType: 'appointment_request' | 'intake_submission';
    sourceId: string;
    channel: 'email' | 'whatsapp';
    destination: string | null;
  }) {
    return this.prisma.formSubmissionAlert.create({ data: input });
  }

  async markDelivered(id: string): Promise<void> {
    await this.prisma.formSubmissionAlert.update({
      where: { id },
      data: {
        status: 'delivered',
        attempts: 1,
        deliveredAt: new Date(),
        lastError: null,
      },
    });
  }

  async markFailed(id: string, lastError: string): Promise<void> {
    await this.prisma.formSubmissionAlert.update({
      where: { id },
      data: { status: 'failed', attempts: 1, lastError },
    });
  }

  /**
   * Links the email ledger rows for one source to its Operations alert.
   * Idempotent: a replay rewrites the same value.
   */
  async linkAlert(
    sourceType: string,
    sourceId: string,
    alertId: string,
  ): Promise<number> {
    const result = await this.prisma.formSubmissionAlert.updateMany({
      where: { sourceType, sourceId, alertId: null },
      data: { alertId },
    });
    return result.count;
  }
}
