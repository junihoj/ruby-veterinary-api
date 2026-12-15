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
import type {
  DownloadGrantIssuedPayload,
  OrderCancelledPayload,
  OrderFulfilmentAdvancedPayload,
  OrderPaymentLinkIssuedPayload,
  OrderPlacedPayload,
  OrderRefundedPayload,
  PaymentCapturedPayload,
  SubscriptionActivatedPayload,
  SubscriptionCancelledPayload,
  SubscriptionPausedPayload,
} from '../../../commerce/application/events/commerce.events';
import type { PaymentFailedPayload } from '../../../commerce/application/events/payment-failed.event';
import type { SubscriptionRenewalFailedPayload } from '../../../commerce/application/events/subscription-renewal-failed.event';
import type {
  DataExportReadyPayload,
  EmailVerificationRequestedPayload,
  PasswordResetRequestedPayload,
} from '../../../identity/application/events/account.events';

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

  // ---- M11 commerce notifications (ids/amounts only in event payloads) ----

  orderPlaced(payload: OrderPlacedPayload, ownerName: string): TemplateContext {
    return {
      subjectLine: payload.hasRx
        ? 'We received your order — awaiting prescription review'
        : 'We received your order',
      preheader: payload.hasRx
        ? 'A veterinarian will review your prescription request.'
        : 'Your order is waiting for payment.',
      recipientName: ownerName,
      headline: payload.hasRx ? 'Order received' : 'Order received',
      intro: payload.hasRx
        ? 'Thank you for your order. Because it contains prescription items, a veterinarian must approve the request before payment. We will email you a secure payment link once it is approved.'
        : 'Thank you for your order. Complete payment using the secure link in your account to start fulfilment.',
      details: [
        { label: 'Order', value: payload.orderId },
        {
          label: 'Items',
          value: `${payload.itemCount} item(s)`,
        },
        { label: 'Total', value: `${payload.amount} ${payload.currency}` },
        {
          label: 'Status',
          value: payload.hasRx
            ? 'Awaiting prescription review'
            : 'Awaiting payment',
        },
      ],
      reference: payload.orderId,
      closing: 'You can review the order any time in your account.',
    };
  }

  orderPaymentLink(
    payload: OrderPaymentLinkIssuedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your prescription has been approved — payment link inside',
      preheader: 'Complete payment to start fulfilment.',
      recipientName: ownerName,
      headline: 'Payment link ready',
      intro:
        'The clinical team has approved your prescription request. Use the secure link below to complete payment for your order.',
      details: [
        { label: 'Order', value: payload.orderId },
        { label: 'Amount', value: `${payload.amount} ${payload.currency}` },
        { label: 'Next step', value: 'Complete payment' },
      ],
      reference: payload.orderId,
      closing: 'The payment link expires with your reservation window.',
      actionUrl: payload.checkoutUrl,
      actionLabel: 'Pay securely',
    };
  }

  orderPaid(
    payload: PaymentCapturedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Payment received — thank you',
      preheader: 'We are preparing your order.',
      recipientName: ownerName,
      headline: 'Payment received',
      intro:
        'We have received your payment and your order is now being prepared. We will email you again when it ships or is ready for collection.',
      details: [
        { label: 'Order', value: payload.orderId },
        { label: 'Amount', value: `${payload.amount} ${payload.currency}` },
        { label: 'Status', value: 'Paid' },
      ],
      reference: payload.orderId,
      closing: 'Thank you for choosing Ruby Veterinary Clinic.',
    };
  }

  orderPaymentFailed(
    payload: PaymentFailedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'We could not process your payment',
      preheader: 'Your order was not completed.',
      recipientName: ownerName,
      headline: 'Payment not completed',
      intro:
        'The payment for your order did not go through, so the order was cancelled and any reserved stock released. You are welcome to place a new order any time.',
      details: [
        { label: 'Order', value: payload.orderId },
        { label: 'Reference', value: payload.failureCode },
        { label: 'Status', value: 'Cancelled' },
      ],
      reference: payload.orderId,
      closing: 'If you need help, please contact the clinic.',
      actionUrl: this.config.clinic.contactUrl,
      actionLabel: 'Contact the clinic',
    };
  }

  orderTransitioned(
    payload: OrderFulfilmentAdvancedPayload,
    ownerName: string,
  ): TemplateContext {
    const copy = this.fulfilmentCopy(payload.to);
    return {
      subjectLine: copy.subjectLine,
      preheader: copy.preheader,
      recipientName: ownerName,
      headline: copy.headline,
      intro: copy.intro,
      details: [
        { label: 'Order', value: payload.orderId },
        { label: 'Status', value: copy.statusLabel },
        { label: 'Method', value: payload.method },
      ],
      reference: payload.orderId,
      closing: copy.closing,
      actionUrl: this.config.clinic.contactUrl,
      actionLabel: 'Contact the clinic',
    };
  }

  orderCancelled(
    payload: OrderCancelledPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your order was cancelled',
      preheader: 'The order will not be processed.',
      recipientName: ownerName,
      headline: 'Order cancelled',
      intro:
        'Your order has been cancelled. If a payment was captured, any refund will follow the original payment method.',
      details: [
        { label: 'Order', value: payload.orderId },
        { label: 'Reason', value: payload.reason },
        { label: 'Status', value: 'Cancelled' },
      ],
      reference: payload.orderId,
      closing: 'If you have questions, please contact the clinic.',
      actionUrl: this.config.clinic.contactUrl,
      actionLabel: 'Contact the clinic',
    };
  }

  orderRefunded(
    payload: OrderRefundedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your refund has been processed',
      preheader: 'Funds will return to your original payment method.',
      recipientName: ownerName,
      headline: 'Refund processed',
      intro:
        'We have processed a refund for your order. Depending on your bank, it may take a few business days to appear.',
      details: [
        { label: 'Order', value: payload.orderId },
        { label: 'Amount', value: `${payload.amount} ${payload.currency}` },
        {
          label: 'Type',
          value: payload.full ? 'Full refund' : 'Partial refund',
        },
      ],
      reference: payload.orderId,
      closing: 'Thank you for your patience.',
    };
  }

  downloadReady(
    payload: DownloadGrantIssuedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your downloads are ready',
      preheader: 'Access your files from your account.',
      recipientName: ownerName,
      headline: 'Downloads ready',
      intro:
        'Your purchase is complete and your download links are ready in your account.',
      details: [
        { label: 'Order', value: payload.orderId },
        {
          label: 'Files',
          value: `${payload.grantIds.length} file(s)`,
        },
      ],
      reference: payload.orderId,
      closing: 'Download links may expire; save your files.',
      actionUrl: `${this.config.email.appPublicUrl}/account/orders`,
      actionLabel: 'Open your orders',
    };
  }

  subscriptionActivated(
    payload: SubscriptionActivatedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your auto-refill is active',
      preheader: 'We will remind you before each delivery.',
      recipientName: ownerName,
      headline: 'Auto-refill active',
      intro:
        'Your auto-refill subscription is active. We will place the next order automatically when it is due.',
      details: [
        { label: 'Subscription', value: payload.subscriptionId },
        { label: 'Next order', value: payload.nextOrderAt },
        { label: 'Status', value: 'Active' },
      ],
      reference: payload.subscriptionId,
      closing: 'You can pause or cancel any time in your account.',
    };
  }

  subscriptionRenewalFailed(
    payload: SubscriptionRenewalFailedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'We could not renew your auto-refill',
      preheader: 'Please check your payment method.',
      recipientName: ownerName,
      headline: 'Auto-refill needs attention',
      intro:
        'We could not place your scheduled auto-refill. We will try again, but please check your payment details in your account.',
      details: [
        { label: 'Subscription', value: payload.subscriptionId },
        { label: 'Period', value: payload.period },
        { label: 'Reason', value: payload.reason },
      ],
      reference: payload.subscriptionId,
      closing: 'Contact the clinic if you need help updating your details.',
      actionUrl: `${this.config.email.appPublicUrl}/account/subscriptions`,
      actionLabel: 'Manage subscriptions',
    };
  }

  subscriptionPaused(
    payload: SubscriptionPausedPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your auto-refill is paused',
      preheader: 'No further orders will be placed until you resume.',
      recipientName: ownerName,
      headline: 'Auto-refill paused',
      intro:
        'Your auto-refill subscription has been paused, so no further orders will be placed automatically.',
      details: [
        { label: 'Subscription', value: payload.subscriptionId },
        { label: 'Reason', value: payload.reason },
        { label: 'Status', value: 'Paused' },
      ],
      reference: payload.subscriptionId,
      closing: 'You can resume any time from your account.',
      actionUrl: `${this.config.email.appPublicUrl}/account/subscriptions`,
      actionLabel: 'Manage subscriptions',
    };
  }

  subscriptionCancelled(
    payload: SubscriptionCancelledPayload,
    ownerName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your auto-refill is cancelled',
      preheader: 'Existing orders are unaffected.',
      recipientName: ownerName,
      headline: 'Auto-refill cancelled',
      intro:
        'Your auto-refill subscription has been cancelled. Any orders already placed are unaffected.',
      details: [
        { label: 'Subscription', value: payload.subscriptionId },
        { label: 'Reason', value: payload.reason },
        { label: 'Status', value: 'Cancelled' },
      ],
      reference: payload.subscriptionId,
      closing: 'Thank you for choosing Ruby Veterinary Clinic.',
    };
  }

  // ---- M13 staff account notifications ----

  staffInvitation(payload: {
    email: string;
    displayName: string | null;
    invitationUrl: string;
    expiresAt: string;
  }): TemplateContext {
    return {
      subjectLine: 'You are invited to the Ruby Veterinary staff portal',
      preheader: 'Set your password to activate your staff account.',
      recipientName:
        payload.displayName?.trim() || payload.email.split('@')[0] || 'there',
      headline: 'Your staff account is ready',
      intro:
        'A practice manager has created a staff account for you. Set a password to activate it and sign in to the back office.',
      details: [
        { label: 'Email', value: payload.email },
        {
          label: 'Expires',
          value: new Intl.DateTimeFormat('en-GB', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: this.config.clinic.timezone,
          }).format(new Date(payload.expiresAt)),
        },
      ],
      closing:
        'If you were not expecting this invitation, please contact the clinic.',
      actionUrl: payload.invitationUrl,
      actionLabel: 'Set your password',
    };
  }

  staffRoleChanged(
    recipientName: string,
    role: string,
    granted: boolean,
  ): TemplateContext {
    const label = role.replace(/_/g, ' ');
    return {
      subjectLine: granted
        ? `Your staff role was updated: ${label}`
        : `A staff role was removed: ${label}`,
      preheader: 'Your access to the back office has changed.',
      recipientName,
      headline: granted ? 'Role granted' : 'Role removed',
      intro: granted
        ? `A practice manager granted you the ${label} role. Sign in again to use the new permissions.`
        : `A practice manager removed the ${label} role from your account. Your remaining access is unchanged.`,
      details: [{ label: 'Role', value: label }],
      closing: 'Contact a practice manager if you have questions.',
      actionUrl: `${this.config.email.appPublicUrl}/admin`,
      actionLabel: 'Open the back office',
    };
  }

  // ---- M14 identity lifecycle notifications ----

  accountWelcome(recipientName: string, email: string): TemplateContext {
    return {
      subjectLine: 'Welcome to Ruby Veterinary Clinic',
      preheader: 'Your client account is ready.',
      recipientName,
      headline: 'Welcome to Ruby Veterinary Clinic',
      intro:
        'Your client account has been created. You can use it to manage appointments, pet records, and orders.',
      details: [
        { label: 'Email', value: email },
        {
          label: 'Next step',
          value: 'Verify your email and add your pet details',
        },
      ],
      closing: 'We are here if you need anything.',
      actionUrl: `${this.config.email.appPublicUrl}/account`,
      actionLabel: 'Open your account',
    };
  }

  passwordReset(
    payload: PasswordResetRequestedPayload,
    recipientName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Reset your Ruby Veterinary password',
      preheader: 'Use the secure link to choose a new password.',
      recipientName,
      headline: 'Reset your password',
      intro:
        'We received a request to reset the password for your Ruby Veterinary account. Use the secure link below to choose a new password.',
      details: [
        { label: 'Requested', value: 'Just now' },
        {
          label: 'Expires',
          value: this.formatExpiry(payload.expiresAt),
        },
      ],
      closing:
        'If you did not request a reset, you can ignore this email and your password will stay the same.',
      actionUrl: payload.resetUrl,
      actionLabel: 'Choose a new password',
    };
  }

  passwordChanged(recipientName: string, email: string): TemplateContext {
    return {
      subjectLine: 'Your Ruby Veterinary password was changed',
      preheader: 'This is a security notification.',
      recipientName,
      headline: 'Password changed',
      intro:
        'The password for your Ruby Veterinary account was changed. If this was you, no action is needed.',
      details: [
        { label: 'Account', value: email },
        { label: 'Changed', value: 'Just now' },
      ],
      closing:
        'If you did not make this change, contact the clinic immediately.',
      actionUrl: `${this.config.email.appPublicUrl}/contact`,
      actionLabel: 'Contact the clinic',
    };
  }

  emailVerification(
    payload: EmailVerificationRequestedPayload,
    recipientName: string,
  ): TemplateContext {
    return {
      subjectLine: 'Verify your email address',
      preheader: 'One click confirms your email address.',
      recipientName,
      headline: 'Verify your email',
      intro:
        'Please confirm your email address so we can keep your account secure and send you important clinic updates.',
      details: [
        { label: 'Expires', value: this.formatExpiry(payload.expiresAt) },
      ],
      closing: 'If you did not create an account, you can ignore this email.',
      actionUrl: payload.verificationUrl,
      actionLabel: 'Verify email address',
    };
  }

  dataExportReady(
    payload: DataExportReadyPayload,
    recipientName: string,
    email: string,
  ): TemplateContext {
    return {
      subjectLine: 'Your data export is ready',
      preheader: 'Download your Ruby Veterinary account archive.',
      recipientName,
      headline: 'Your data export is ready',
      intro:
        'We have prepared the export of your Ruby Veterinary account data. Use the secure link below to download your archive.',
      details: [
        { label: 'Email', value: email },
        { label: 'Expires', value: this.formatExpiry(payload.expiresAt) },
      ],
      closing:
        'If you did not request this export, please contact the clinic immediately.',
      actionUrl: payload.downloadUrl,
      actionLabel: 'Download your archive',
    };
  }

  private formatExpiry(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.config.clinic.timezone,
    }).format(date);
  }
  private fulfilmentCopy(to: string): {
    subjectLine: string;
    preheader: string;
    headline: string;
    intro: string;
    statusLabel: string;
    closing: string;
  } {
    switch (to) {
      case 'shipped':
        return {
          subjectLine: 'Your order has shipped',
          preheader: 'Your order is on its way.',
          headline: 'Order shipped',
          intro:
            'Your order has been dispatched. Tracking details, if available, are shown in your account.',
          statusLabel: 'Shipped',
          closing: 'Thank you for choosing Ruby Veterinary Clinic.',
        };
      case 'ready_for_pickup':
        return {
          subjectLine: 'Your order is ready for pickup',
          preheader: 'Collect your order from the clinic.',
          headline: 'Ready for pickup',
          intro:
            'Your order is ready to collect from Ruby Veterinary Clinic. Please bring your order reference when you visit.',
          statusLabel: 'Ready for pickup',
          closing: 'We look forward to seeing you.',
        };
      case 'picked_up':
        return {
          subjectLine: 'Your order was collected',
          preheader: 'Thank you for collecting your order.',
          headline: 'Order collected',
          intro:
            'Your order has been collected from Ruby Veterinary Clinic. If anything is missing or damaged, please contact the clinic.',
          statusLabel: 'Collected',
          closing: 'Thank you for choosing Ruby Veterinary Clinic.',
        };
      case 'cancelled':
        return {
          subjectLine: 'Your fulfilment was cancelled',
          preheader: 'The order will not be delivered.',
          headline: 'Fulfilment cancelled',
          intro:
            'The fulfilment of your order has been cancelled. If a payment was captured, any refund will follow the original payment method.',
          statusLabel: 'Cancelled',
          closing: 'If you have questions, please contact the clinic.',
        };
      default:
        return {
          subjectLine: 'Your order was delivered',
          preheader: 'We hope everything arrived safely.',
          headline: 'Order delivered',
          intro:
            'Your order has been marked as delivered. If anything is missing or damaged, please contact the clinic.',
          statusLabel: 'Delivered',
          closing: 'Thank you for choosing Ruby Veterinary Clinic.',
        };
    }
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
