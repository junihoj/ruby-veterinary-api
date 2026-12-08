import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import type { TemplateContext } from '../../templates/contexts';
import type { AppointmentRequestedPayload } from '../../../care-coordination/application/events/appointment-requested.event';
import type { IntakeSubmittedPayload } from '../../../care-coordination/application/events/intake-submitted.event';
import type { IntakeCompletePayload } from '../../../care-coordination/application/events/intake-complete.event';
import type { PrescriptionRequestedPayload } from '../../../pharmacy-authorisation/application/events/prescription-requested.event';
import type { PrescriptionApprovedPayload } from '../../../pharmacy-authorisation/application/events/prescription-approved.event';
import type { PrescriptionRejectedPayload } from '../../../pharmacy-authorisation/application/events/prescription-rejected.event';
import type { PrescriptionQueriedPayload } from '../../../pharmacy-authorisation/application/events/prescription-queried.event';
import type { NewsletterSubscriptionRequestedPayload } from '../../../publishing/application/events/newsletter-subscription-requested.event';
import type { NewsletterSubscribedPayload } from '../../../publishing/application/events/newsletter-subscribed.event';

@Injectable()
export class NotificationContextFactory {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  appointmentOwner(payload: AppointmentRequestedPayload): TemplateContext {
    return {
      subjectLine: 'We received your appointment request',
      preheader: 'Our team will confirm your appointment shortly.',
      recipientName: payload.contactName,
      headline: 'Appointment request received',
      intro:
        'Thank you for contacting Ruby Veterinary Clinic. We have received your request and the team will confirm the next available appointment.',
      details: [
        {
          label: 'Pet',
          value: this.petLabel(payload.petName, payload.petSpecies),
        },
        { label: 'Reason', value: payload.reason },
        { label: 'Urgency', value: payload.urgency },
        {
          label: 'Preferred window',
          value: this.preferredWindow(
            payload.preferredWindowStart,
            payload.preferredWindowEnd,
          ),
        },
      ],
      reference: payload.appointmentRequestId,
      closing:
        'If your pet needs urgent care, please call the clinic directly.',
      actionUrl: this.config.clinic.contactUrl,
      actionLabel: 'Visit the clinic website',
    };
  }

  appointmentStaff(payload: AppointmentRequestedPayload): TemplateContext {
    return {
      subjectLine: `New appointment request: ${payload.petName} (${payload.urgency})`,
      preheader: 'A new appointment request is waiting in the dashboard.',
      recipientName: 'Front desk team',
      headline: 'New appointment request',
      intro:
        'A new appointment request has arrived. Review the dashboard queue and contact the owner to confirm the booking.',
      details: [
        { label: 'Owner', value: payload.contactName },
        { label: 'Phone', value: payload.contactPhone },
        { label: 'Email', value: payload.contactEmail },
        {
          label: 'Pet',
          value: this.petLabel(payload.petName, payload.petSpecies),
        },
        { label: 'Reason', value: payload.reason },
        { label: 'Urgency', value: payload.urgency },
        {
          label: 'Preferred window',
          value: this.preferredWindow(
            payload.preferredWindowStart,
            payload.preferredWindowEnd,
          ),
        },
      ],
      reference: payload.appointmentRequestId,
      closing: 'Open the staff dashboard to triage this request.',
      actionUrl: `${this.config.email.appPublicUrl}/admin/appointment-requests`,
      actionLabel: 'Open appointment queue',
    };
  }

  intakeOwner(payload: IntakeSubmittedPayload): TemplateContext {
    return {
      subjectLine: 'We received your intake form',
      preheader: 'The clinic will review your submission.',
      recipientName: payload.contactName,
      headline: 'Intake form received',
      intro:
        'Thank you for sending your pet’s intake information. Our team will review it and contact you if anything else is needed.',
      details: [
        { label: 'Submission', value: 'New client intake' },
        { label: 'Uploads', value: `${payload.uploadIds.length} file(s)` },
        {
          label: 'Existing client',
          value: payload.existingClient ? 'Yes' : 'No',
        },
      ],
      reference: payload.intakeSubmissionId,
      closing:
        'Please call us if your pet’s condition changes before we contact you.',
    };
  }

  intakeStaff(payload: IntakeSubmittedPayload): TemplateContext {
    return {
      subjectLine: `New intake submission: ${payload.contactName}`,
      preheader: 'A new intake submission is ready for review.',
      recipientName: 'Front desk team',
      headline: 'New intake submission',
      intro:
        'A new intake submission has arrived. Review the client details and uploaded history before accepting the record.',
      details: [
        { label: 'Owner', value: payload.contactName },
        { label: 'Phone', value: payload.contactPhone },
        { label: 'Email', value: payload.contactEmail },
        {
          label: 'Existing client',
          value: payload.existingClient ? 'Yes' : 'No',
        },
        { label: 'Uploads', value: `${payload.uploadIds.length} file(s)` },
      ],
      reference: payload.intakeSubmissionId,
      closing: 'Open the staff dashboard to review this intake.',
      actionUrl: `${this.config.email.appPublicUrl}/admin/intake`,
      actionLabel: 'Open intake queue',
    };
  }

  intakeAccepted(payload: IntakeCompletePayload): TemplateContext {
    return {
      subjectLine: 'Your pet’s record is ready',
      preheader: 'We have accepted your intake submission.',
      recipientName: payload.contactName,
      headline: 'Your intake has been accepted',
      intro:
        'We have added your pet’s record to our system. You can now use the client portal for appointments and prescription requests.',
      details: [
        { label: 'Client', value: payload.contactName },
        {
          label: 'Pets',
          value:
            payload.petNames.length > 0
              ? payload.petNames.join(', ')
              : `${payload.petIds.length} pet(s)`,
        },
        { label: 'Next step', value: 'Book an appointment' },
      ],
      reference: payload.intakeSubmissionId,
      closing: 'Thank you for choosing Ruby Veterinary Clinic.',
      actionUrl: this.config.clinic.bookingUrl,
      actionLabel: 'Book an appointment',
    };
  }

  prescriptionOwner(
    kind: 'submitted' | 'approved' | 'rejected' | 'queried',
    payload:
      | PrescriptionRequestedPayload
      | PrescriptionApprovedPayload
      | PrescriptionRejectedPayload
      | PrescriptionQueriedPayload,
    petName: string | null,
    ownerName: string,
  ): TemplateContext {
    const pet = petName ?? 'Your pet';
    const base = {
      preheader: 'The clinical team has reviewed your prescription request.',
      recipientName: ownerName,
      reference: payload.prescriptionRequestId,
    };
    if (kind === 'submitted') {
      return {
        ...base,
        subjectLine: 'Prescription request submitted',
        headline: 'Prescription request submitted',
        intro:
          'Your prescription request has been sent to the clinical team for review. We will email you when a decision is available.',
        details: [
          { label: 'Pet', value: pet },
          { label: 'Order', value: payload.orderId },
          { label: 'Status', value: 'Awaiting clinical review' },
        ],
        closing: 'You do not need to do anything else right now.',
      };
    }
    if (kind === 'approved') {
      return {
        ...base,
        subjectLine: 'Prescription approved',
        headline: 'Prescription approved',
        intro:
          'The clinical team has approved your prescription request. Your order can now continue through fulfilment.',
        details: [
          { label: 'Pet', value: pet },
          { label: 'Order', value: payload.orderId },
          { label: 'Decision', value: 'Approved' },
        ],
        closing: 'Thank you for your patience.',
      };
    }
    if (kind === 'rejected') {
      return {
        ...base,
        subjectLine: 'Prescription request update',
        headline: 'Prescription request not approved',
        intro:
          'The clinical team has reviewed your prescription request and could not approve it in its current form. Please contact the clinic if you would like to discuss the decision.',
        details: [
          { label: 'Pet', value: pet },
          { label: 'Order', value: payload.orderId },
          {
            label: 'Reason',
            value: (payload as PrescriptionRejectedPayload).reasonText,
          },
        ],
        closing: 'The clinic is happy to help you find the right next step.',
        actionUrl: this.config.clinic.contactUrl,
        actionLabel: 'Contact the clinic',
      };
    }
    return {
      ...base,
      subjectLine: 'A question about your prescription request',
      headline: 'We need more information',
      intro:
        'The clinical team has a question about your prescription request. Please reply to the clinic with the requested information so the review can continue.',
      details: [
        { label: 'Pet', value: pet },
        { label: 'Order', value: payload.orderId },
        {
          label: 'Question',
          value: (payload as PrescriptionQueriedPayload).question,
        },
      ],
      closing: 'The request remains open while we wait for your reply.',
      actionUrl: this.config.clinic.contactUrl,
      actionLabel: 'Contact the clinic',
    };
  }

  prescriptionStaff(
    payload: PrescriptionRequestedPayload,
    ownerName: string,
    petName: string | null,
  ): TemplateContext {
    return {
      subjectLine: 'Prescription review needed',
      preheader: 'A prescription request is waiting for clinical review.',
      recipientName: 'Clinical team',
      headline: 'Prescription review needed',
      intro:
        'A new prescription request is waiting for clinical review. Open the pharmacy queue to record a decision.',
      details: [
        { label: 'Owner', value: ownerName },
        { label: 'Pet', value: petName ?? payload.petId },
        { label: 'Order', value: payload.orderId },
        { label: 'Request', value: payload.prescriptionRequestId },
      ],
      reference: payload.prescriptionRequestId,
      closing: 'Open the pharmacy queue to review this request.',
      actionUrl: `${this.config.email.appPublicUrl}/admin/pharmacy`,
      actionLabel: 'Open pharmacy queue',
    };
  }

  newsletterConfirm(
    payload: NewsletterSubscriptionRequestedPayload,
  ): TemplateContext {
    return {
      subjectLine: 'Please confirm your newsletter subscription',
      preheader: 'One click confirms your email address.',
      recipientName: payload.email,
      headline: 'Confirm your newsletter subscription',
      intro:
        'Please confirm that you would like to receive occasional news, pet care advice, and clinic updates from Ruby Veterinary Clinic.',
      details: [
        { label: 'Email', value: payload.email },
        {
          label: 'Expires',
          value: `${this.config.newsletter.confirmTtlHours} hours`,
        },
      ],
      closing:
        'If you did not request this subscription, you can ignore this email.',
      actionUrl: payload.confirmationUrl,
      actionLabel: 'Confirm subscription',
      unsubscribeUrl: payload.unsubscribeUrl,
    };
  }

  newsletterWelcome(payload: NewsletterSubscribedPayload): TemplateContext {
    return {
      subjectLine: 'Welcome to the Ruby Veterinary newsletter',
      preheader: 'Thank you for confirming your subscription.',
      recipientName: payload.email,
      headline: 'You’re subscribed',
      intro:
        'Thank you for confirming your subscription. We’ll send occasional clinic news, seasonal pet care advice, and practical reminders.',
      details: [
        { label: 'Email', value: payload.email },
        { label: 'Frequency', value: 'Occasional emails' },
      ],
      closing: 'Thank you for being part of the Ruby Veterinary community.',
      actionUrl: `${this.config.email.appPublicUrl}/blog`,
      actionLabel: 'Read the latest articles',
      unsubscribeUrl: payload.unsubscribeUrl,
    };
  }

  private petLabel(name: string, species: string | null): string {
    return species ? `${name} (${species})` : name;
  }

  private preferredWindow(start: string | null, end: string | null): string {
    if (!start && !end) return 'Not specified';
    const format = (value: string) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value;
      return new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: this.config.clinic.timezone,
      }).format(date);
    };
    if (start && end) return `${format(start)} – ${format(end)}`;
    return format(start ?? end ?? '');
  }
}
