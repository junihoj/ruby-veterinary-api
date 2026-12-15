import type { TemplateContext, TemplateId } from './contexts';

const unsubscribeUrl =
  'http://localhost:3000/api/v1/newsletter/unsubscribe?token=fixture-unsubscribe-token';

const fixtures: Record<TemplateId, TemplateContext> = {
  'appointment-request-received': {
    subjectLine: 'We received your appointment request',
    preheader: 'Our team will confirm your appointment shortly.',
    recipientName: 'Mabel',
    headline: 'Appointment request received',
    intro:
      'Thank you for contacting Ruby Veterinary Clinic. We have received your request and the team will confirm the next available appointment.',
    details: [
      { label: 'Pet', value: 'Biscuit (dog)' },
      { label: 'Reason', value: 'Annual vaccination' },
      { label: 'Urgency', value: 'Routine' },
      { label: 'Preferred window', value: 'Weekday mornings' },
    ],
    closing: 'If your pet needs urgent care, please call the clinic directly.',
    reference: 'apt_fixture',
    actionUrl: 'https://ruby-veterinary.com',
    actionLabel: 'Visit the clinic website',
  },
  'appointment-request-staff-alert': {
    subjectLine: 'New appointment request: Biscuit (routine)',
    preheader: 'A new appointment request is waiting in the dashboard.',
    recipientName: 'Front desk team',
    headline: 'New appointment request',
    intro:
      'A new appointment request has arrived. Review the dashboard queue and contact the owner to confirm the booking.',
    details: [
      { label: 'Owner', value: 'Mabel Whitcombe' },
      { label: 'Phone', value: '+44 20 7999 1234' },
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Pet', value: 'Biscuit (dog)' },
      { label: 'Reason', value: 'Annual vaccination' },
      { label: 'Urgency', value: 'Routine' },
    ],
    closing: 'Open the staff dashboard to triage this request.',
    reference: 'apt_fixture',
    actionUrl: 'https://ruby-veterinary.com/admin/appointment-requests',
    actionLabel: 'Open appointment queue',
  },
  'intake-received': {
    subjectLine: 'We received your intake form',
    preheader: 'The clinic will review your submission.',
    recipientName: 'Mabel',
    headline: 'Intake form received',
    intro:
      'Thank you for sending your pet’s intake information. Our team will review it and contact you if anything else is needed.',
    details: [
      { label: 'Pet', value: 'Biscuit' },
      { label: 'Submission', value: 'New client intake' },
      { label: 'Uploads', value: '2 files received' },
    ],
    closing:
      'Please call us if your pet’s condition changes before we contact you.',
    reference: 'int_fixture',
  },
  'intake-staff-alert': {
    subjectLine: 'New intake submission: Biscuit',
    preheader: 'A new intake submission is ready for review.',
    recipientName: 'Front desk team',
    headline: 'New intake submission',
    intro:
      'A new intake submission has arrived. Review the client details and uploaded history before accepting the record.',
    details: [
      { label: 'Owner', value: 'Mabel Whitcombe' },
      { label: 'Phone', value: '+44 20 7999 1234' },
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Existing client', value: 'No' },
      { label: 'Uploads', value: '2 files' },
    ],
    closing: 'Open the staff dashboard to review this intake.',
    reference: 'int_fixture',
    actionUrl: 'https://ruby-veterinary.com/admin/intake',
    actionLabel: 'Open intake queue',
  },
  'intake-accepted': {
    subjectLine: 'Your pet’s record is ready',
    preheader: 'We have accepted your intake submission.',
    recipientName: 'Mabel',
    headline: 'Your intake has been accepted',
    intro:
      'We have added your pet’s record to our system. You can now use the client portal for appointments and prescription requests.',
    details: [
      { label: 'Client', value: 'Mabel Whitcombe' },
      { label: 'Pets', value: 'Biscuit' },
      { label: 'Next step', value: 'Book an appointment' },
    ],
    closing: 'Thank you for choosing Ruby Veterinary Clinic.',
    reference: 'int_fixture',
    actionUrl: 'https://ruby-veterinary.com/book',
    actionLabel: 'Book an appointment',
  },
  'prescription-submitted': {
    subjectLine: 'Prescription request submitted',
    preheader: 'The clinical team will review your request.',
    recipientName: 'Mabel',
    headline: 'Prescription request submitted',
    intro:
      'Your prescription request has been sent to the clinical team for review. We will email you when a decision is available.',
    details: [
      { label: 'Pet', value: 'Biscuit' },
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Items', value: '2 prescription items' },
    ],
    closing: 'You do not need to do anything else right now.',
    reference: 'rx_fixture',
  },
  'prescription-approved': {
    subjectLine: 'Prescription approved',
    preheader: 'Your prescription has been approved.',
    recipientName: 'Mabel',
    headline: 'Prescription approved',
    intro:
      'The clinical team has approved your prescription request. Your order can now continue through fulfilment.',
    details: [
      { label: 'Pet', value: 'Biscuit' },
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Decision', value: 'Approved' },
    ],
    closing: 'Thank you for your patience.',
    reference: 'rx_fixture',
  },
  'prescription-rejected': {
    subjectLine: 'Prescription request update',
    preheader: 'The clinical team has reviewed your request.',
    recipientName: 'Mabel',
    headline: 'Prescription request not approved',
    intro:
      'The clinical team has reviewed your prescription request and could not approve it in its current form. Please contact the clinic if you would like to discuss the decision.',
    details: [
      { label: 'Pet', value: 'Biscuit' },
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Reason', value: 'Further examination required' },
    ],
    closing: 'The clinic is happy to help you find the right next step.',
    reference: 'rx_fixture',
    actionUrl: 'https://ruby-veterinary.com/contact',
    actionLabel: 'Contact the clinic',
  },
  'prescription-queried': {
    subjectLine: 'A question about your prescription request',
    preheader: 'The clinical team needs a little more information.',
    recipientName: 'Mabel',
    headline: 'We need more information',
    intro:
      'The clinical team has a question about your prescription request. Please reply to the clinic with the requested information so the review can continue.',
    details: [
      { label: 'Pet', value: 'Biscuit' },
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Question', value: 'Has Biscuit taken this medication before?' },
    ],
    closing: 'The request remains open while we wait for your reply.',
    reference: 'rx_fixture',
    actionUrl: 'https://ruby-veterinary.com/contact',
    actionLabel: 'Contact the clinic',
  },
  'order-received': {
    subjectLine: 'We received your order',
    preheader: 'Your order is being prepared.',
    recipientName: 'Mabel',
    headline: 'Order received',
    intro:
      'Thank you for your order. We are preparing it now and will email you again when its status changes.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Total', value: '£42.50' },
      { label: 'Delivery', value: 'Standard delivery' },
    ],
    closing: 'You can view your order in your account at any time.',
    reference: 'ord_fixture',
    actionUrl: 'https://ruby-veterinary.com/account/orders',
    actionLabel: 'View order',
  },
  'order-awaiting-prescription': {
    subjectLine: 'Your order is waiting for prescription review',
    preheader: 'A clinician must approve a prescription item.',
    recipientName: 'Mabel',
    headline: 'Prescription review needed',
    intro:
      'Your order contains a prescription item and is on hold while the clinical team reviews it. We will continue processing the order once a decision is recorded.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Status', value: 'Awaiting prescription approval' },
      { label: 'Pet', value: 'Biscuit' },
    ],
    closing: 'No action is needed unless the clinic contacts you.',
    reference: 'ord_fixture',
  },
  'order-payment-link': {
    subjectLine: 'Complete payment for your order',
    preheader: 'Your secure payment link is ready.',
    recipientName: 'Mabel',
    headline: 'Payment link ready',
    intro:
      'Your order is ready for payment. Use the secure link below to complete checkout. The link expires for your security.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Amount', value: '£42.50' },
      { label: 'Expires', value: '48 hours' },
    ],
    closing: 'If you did not request this order, please contact the clinic.',
    reference: 'ord_fixture',
    actionUrl: 'https://ruby-veterinary.com/pay/fixture',
    actionLabel: 'Pay securely',
  },
  'order-paid': {
    subjectLine: 'Payment received',
    preheader: 'Thank you — your order is confirmed.',
    recipientName: 'Mabel',
    headline: 'Payment received',
    intro:
      'We have received your payment and your order is confirmed. We will let you know when it is ready.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Amount', value: '£42.50' },
      { label: 'Status', value: 'Paid' },
    ],
    closing: 'Thank you for shopping with Ruby Veterinary Clinic.',
    reference: 'ord_fixture',
  },
  'order-payment-failed': {
    subjectLine: 'Payment could not be completed',
    preheader: 'Your order is still waiting for payment.',
    recipientName: 'Mabel',
    headline: 'Payment failed',
    intro:
      'We could not complete the payment for your order. Your order is still waiting, and you can try again with the secure payment link.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Amount', value: '£42.50' },
      { label: 'Status', value: 'Payment failed' },
    ],
    closing: 'If the problem continues, please contact the clinic.',
    reference: 'ord_fixture',
    actionUrl: 'https://ruby-veterinary.com/pay/fixture',
    actionLabel: 'Try payment again',
  },
  'order-shipped': {
    subjectLine: 'Your order has shipped',
    preheader: 'Your parcel is on its way.',
    recipientName: 'Mabel',
    headline: 'Order shipped',
    intro:
      'Your order has left the clinic and is on its way. Tracking details will appear in your account when available.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Carrier', value: 'Royal Mail' },
      { label: 'Tracking', value: 'Pending' },
    ],
    closing: 'Thank you for your order.',
    reference: 'ord_fixture',
  },
  'order-ready-for-pickup': {
    subjectLine: 'Your order is ready for pickup',
    preheader: 'Collect your order from the clinic.',
    recipientName: 'Mabel',
    headline: 'Ready for pickup',
    intro:
      'Your order is ready to collect from Ruby Veterinary Clinic. Please bring your order reference when you visit.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Clinic', value: 'Ruby Veterinary Clinic' },
      { label: 'Address', value: '1 Ruby Lane, London, GB' },
    ],
    closing: 'We look forward to seeing you.',
    reference: 'ord_fixture',
  },
  'order-picked-up': {
    subjectLine: 'Your order was collected',
    preheader: 'Thank you for collecting your order.',
    recipientName: 'Mabel',
    headline: 'Order collected',
    intro:
      'Your order has been collected from Ruby Veterinary Clinic. If anything is missing or damaged, please contact the clinic.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Status', value: 'Collected' },
    ],
    closing: 'Thank you for choosing Ruby Veterinary Clinic.',
    reference: 'ord_fixture',
  },
  'order-delivered': {
    subjectLine: 'Your order was delivered',
    preheader: 'We hope everything arrived safely.',
    recipientName: 'Mabel',
    headline: 'Order delivered',
    intro:
      'Your order has been marked as delivered. If anything is missing or damaged, please contact the clinic.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Status', value: 'Delivered' },
    ],
    closing: 'Thank you for choosing Ruby Veterinary Clinic.',
    reference: 'ord_fixture',
  },
  'order-cancelled': {
    subjectLine: 'Your order was cancelled',
    preheader: 'The order will not be processed.',
    recipientName: 'Mabel',
    headline: 'Order cancelled',
    intro:
      'Your order has been cancelled. If a payment was captured, any refund will follow the original payment method.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Status', value: 'Cancelled' },
    ],
    closing: 'Please contact the clinic if you have any questions.',
    reference: 'ord_fixture',
  },
  'order-refunded': {
    subjectLine: 'Your refund has been processed',
    preheader: 'The refund is on its way.',
    recipientName: 'Mabel',
    headline: 'Refund processed',
    intro:
      'We have processed a refund for your order. Your bank may take a few working days to show it.',
    details: [
      { label: 'Order', value: 'ord_fixture' },
      { label: 'Amount', value: '£42.50' },
      { label: 'Status', value: 'Refunded' },
    ],
    closing: 'Thank you for your patience.',
    reference: 'ord_fixture',
  },
  'download-ready': {
    subjectLine: 'Your download is ready',
    preheader: 'A secure download link is waiting for you.',
    recipientName: 'Mabel',
    headline: 'Download ready',
    intro:
      'Your digital purchase is ready. Use the secure link below to download it. The link is time-limited.',
    details: [
      { label: 'Item', value: 'Senior cat feeding guide' },
      { label: 'Format', value: 'PDF' },
      { label: 'Expires', value: '24 hours' },
    ],
    closing:
      'If the link expires, you can request a new one from your account.',
    actionUrl: 'https://ruby-veterinary.com/downloads/fixture',
    actionLabel: 'Download file',
  },
  'subscription-activated': {
    subjectLine: 'Your subscription is active',
    preheader: 'Your repeat order schedule has started.',
    recipientName: 'Mabel',
    headline: 'Subscription activated',
    intro:
      'Your subscription is active. We will prepare the next order according to your schedule and notify you before it is charged.',
    details: [
      { label: 'Subscription', value: 'sub_fixture' },
      { label: 'Next order', value: '15 January 2027' },
      { label: 'Frequency', value: 'Every 8 weeks' },
    ],
    closing: 'You can manage the subscription from your account.',
    reference: 'sub_fixture',
  },
  'subscription-renewal-failed': {
    subjectLine: 'Subscription renewal needs attention',
    preheader: 'We could not renew your subscription.',
    recipientName: 'Mabel',
    headline: 'Renewal failed',
    intro:
      'We could not complete the latest subscription renewal. Please update your payment details or contact the clinic so your schedule can continue.',
    details: [
      { label: 'Subscription', value: 'sub_fixture' },
      { label: 'Status', value: 'Payment failed' },
    ],
    closing: 'Your subscription remains paused until the issue is resolved.',
    reference: 'sub_fixture',
    actionUrl: 'https://ruby-veterinary.com/account/subscriptions',
    actionLabel: 'Manage subscription',
  },
  'subscription-paused': {
    subjectLine: 'Your subscription is paused',
    preheader: 'No orders will be created while it is paused.',
    recipientName: 'Mabel',
    headline: 'Subscription paused',
    intro:
      'Your subscription has been paused. No further orders will be created until you resume it.',
    details: [
      { label: 'Subscription', value: 'sub_fixture' },
      { label: 'Status', value: 'Paused' },
    ],
    closing: 'You can resume at any time from your account.',
    reference: 'sub_fixture',
  },
  'subscription-cancelled': {
    subjectLine: 'Your subscription has been cancelled',
    preheader: 'The repeat order schedule has ended.',
    recipientName: 'Mabel',
    headline: 'Subscription cancelled',
    intro:
      'Your subscription has been cancelled. Existing orders are unaffected and will continue through their normal fulfilment.',
    details: [
      { label: 'Subscription', value: 'sub_fixture' },
      { label: 'Status', value: 'Cancelled' },
    ],
    closing: 'Thank you for being a Ruby Veterinary Clinic client.',
    reference: 'sub_fixture',
  },
  'newsletter-confirm': {
    subjectLine: 'Please confirm your newsletter subscription',
    preheader: 'One click confirms your email address.',
    recipientName: 'Mabel',
    headline: 'Confirm your newsletter subscription',
    intro:
      'Please confirm that you would like to receive occasional news, pet care advice, and clinic updates from Ruby Veterinary Clinic.',
    details: [
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Expires', value: '48 hours' },
    ],
    closing:
      'If you did not request this subscription, you can ignore this email.',
    actionUrl:
      'http://localhost:3000/api/v1/newsletter/confirm?token=fixture-confirm-token',
    actionLabel: 'Confirm subscription',
    unsubscribeUrl,
  },
  'newsletter-welcome': {
    subjectLine: 'Welcome to the Ruby Veterinary newsletter',
    preheader: 'Thank you for confirming your subscription.',
    recipientName: 'Mabel',
    headline: 'You’re subscribed',
    intro:
      'Thank you for confirming your subscription. We’ll send occasional clinic news, seasonal pet care advice, and practical reminders.',
    details: [
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Frequency', value: 'Occasional emails' },
    ],
    closing: 'Thank you for being part of the Ruby Veterinary community.',
    actionUrl: 'https://ruby-veterinary.com/blog',
    actionLabel: 'Read the latest articles',
    unsubscribeUrl,
  },
  'account-welcome': {
    subjectLine: 'Welcome to Ruby Veterinary Clinic',
    preheader: 'Your client account is ready.',
    recipientName: 'Mabel',
    headline: 'Welcome to Ruby Veterinary Clinic',
    intro:
      'Your client account has been created. You can use it to manage appointments, pet records, and orders.',
    details: [
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Next step', value: 'Add your pet’s details' },
    ],
    closing: 'We are here if you need anything.',
    actionUrl: 'https://ruby-veterinary.com/account',
    actionLabel: 'Open your account',
  },
  'password-reset': {
    subjectLine: 'Reset your Ruby Veterinary password',
    preheader: 'Use the secure link to choose a new password.',
    recipientName: 'Mabel',
    headline: 'Reset your password',
    intro:
      'We received a request to reset the password for your Ruby Veterinary account. Use the secure link below to choose a new password.',
    details: [
      { label: 'Requested', value: 'Just now' },
      { label: 'Expires', value: '30 minutes' },
    ],
    closing:
      'If you did not request a reset, you can ignore this email and your password will stay the same.',
    actionUrl: 'https://ruby-veterinary.com/reset-password/fixture',
    actionLabel: 'Choose a new password',
  },
  'password-changed': {
    subjectLine: 'Your Ruby Veterinary password was changed',
    preheader: 'This is a security notification.',
    recipientName: 'Mabel',
    headline: 'Password changed',
    intro:
      'The password for your Ruby Veterinary account was changed. If this was you, no action is needed.',
    details: [
      { label: 'Account', value: 'mabel@example.com' },
      { label: 'Changed', value: 'Just now' },
    ],
    closing: 'If you did not make this change, contact the clinic immediately.',
    actionUrl: 'https://ruby-veterinary.com/contact',
    actionLabel: 'Contact the clinic',
  },
  'email-verification': {
    subjectLine: 'Verify your email address',
    preheader: 'One click confirms your email address.',
    recipientName: 'Mabel',
    headline: 'Verify your email',
    intro:
      'Please confirm your email address so we can keep your account secure and send you important clinic updates.',
    details: [
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Expires', value: '24 hours' },
    ],
    closing: 'If you did not create an account, you can ignore this email.',
    actionUrl:
      'https://ruby-veterinary.com/verify-email?token=fixture-verify-token',
    actionLabel: 'Verify email address',
  },
  'data-export-ready': {
    subjectLine: 'Your data export is ready',
    preheader: 'Download your Ruby Veterinary account archive.',
    recipientName: 'Mabel',
    headline: 'Your data export is ready',
    intro:
      'We have prepared the export of your Ruby Veterinary account data. Use the secure link below to download your archive.',
    details: [
      { label: 'Email', value: 'mabel@example.com' },
      { label: 'Expires', value: '24 hours' },
    ],
    closing:
      'If you did not request this export, please contact the clinic immediately.',
    actionUrl:
      'https://storage.example.com/exports/fixture/archive.json.gz?X-Amz-Signature=fixture',
    actionLabel: 'Download your archive',
  },
  'staff-invitation': {
    subjectLine: 'You are invited to the Ruby Veterinary staff portal',
    preheader: 'Set your password to activate your staff account.',
    recipientName: 'Alex',
    headline: 'Staff account invitation',
    intro:
      'You have been invited to the Ruby Veterinary staff portal. Use the secure link below to set your password and activate your account.',
    details: [
      { label: 'Role', value: 'Receptionist' },
      { label: 'Expires', value: '48 hours' },
    ],
    closing:
      'If you were not expecting this invitation, please contact the practice manager.',
    actionUrl: 'https://ruby-veterinary.com/staff/set-password/fixture',
    actionLabel: 'Set your password',
  },
  'staff-role-changed': {
    subjectLine: 'Your staff role has changed',
    preheader: 'Your access permissions have been updated.',
    recipientName: 'Alex',
    headline: 'Staff role updated',
    intro:
      'Your role at Ruby Veterinary Clinic has changed. The new permissions apply the next time you sign in.',
    details: [
      { label: 'Previous role', value: 'Receptionist' },
      { label: 'New role', value: 'Practice manager' },
      { label: 'Changed', value: 'Just now' },
    ],
    closing: 'Contact the practice manager if this change was unexpected.',
  },
  'ops-alert-digest': {
    subjectLine: 'Operations alert digest',
    preheader: 'A summary of items needing staff attention.',
    recipientName: 'Operations team',
    headline: 'Operations alert digest',
    intro:
      'The following operational items need attention. Review the dashboard for the full queue and ownership.',
    details: [
      { label: 'Dead email deliveries', value: '2' },
      { label: 'Unclaimed form alerts', value: '4' },
      { label: 'Open handovers', value: '1' },
    ],
    closing: 'Open the operations dashboard to review these items.',
    actionUrl: 'https://ruby-veterinary.com/admin/operations',
    actionLabel: 'Open operations dashboard',
  },
};

export function fixtureFor(id: TemplateId): TemplateContext {
  return fixtures[id];
}

export const TEMPLATE_FIXTURES = fixtures;
