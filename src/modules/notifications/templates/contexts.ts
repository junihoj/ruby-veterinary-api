export const TEMPLATE_IDS = [
  'appointment-request-received',
  'appointment-request-staff-alert',
  'intake-received',
  'intake-staff-alert',
  'intake-accepted',
  'prescription-submitted',
  'prescription-approved',
  'prescription-rejected',
  'prescription-queried',
  'order-received',
  'order-awaiting-prescription',
  'order-payment-link',
  'order-paid',
  'order-payment-failed',
  'order-shipped',
  'order-ready-for-pickup',
  'order-picked-up',
  'order-delivered',
  'order-cancelled',
  'order-refunded',
  'download-ready',
  'subscription-activated',
  'subscription-renewal-failed',
  'subscription-paused',
  'subscription-cancelled',
  'newsletter-confirm',
  'newsletter-welcome',
  'account-welcome',
  'password-reset',
  'password-changed',
  'email-verification',
  'data-export-ready',
  'staff-invitation',
  'staff-role-changed',
  'ops-alert-digest',
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export interface TemplateDetail {
  label: string;
  value: string;
}

/**
 * Shared, data-driven context. Template-specific copy and detail rows live in
 * fixtures; the layout, escaping, and required-field checks are common.
 */
export interface TemplateContext {
  subjectLine: string;
  preheader: string;
  recipientName: string;
  headline: string;
  intro: string;
  details: TemplateDetail[];
  closing: string;
  reference?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  note?: string | null;
  unsubscribeUrl?: string | null;
}

export class TemplateRenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateRenderError';
  }
}

function requireString(
  id: TemplateId,
  context: TemplateContext,
  field: keyof TemplateContext,
): void {
  const value = context[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TemplateRenderError(
      `Template ${id} requires a non-empty ${String(field)}.`,
    );
  }
}

export function validateTemplateContext(
  id: TemplateId,
  context: TemplateContext,
): void {
  for (const field of [
    'subjectLine',
    'preheader',
    'recipientName',
    'headline',
    'intro',
    'closing',
  ] as const) {
    requireString(id, context, field);
  }
  if (!Array.isArray(context.details) || context.details.length === 0) {
    throw new TemplateRenderError(
      `Template ${id} requires at least one detail row.`,
    );
  }
  for (const detail of context.details) {
    if (
      !detail ||
      typeof detail.label !== 'string' ||
      typeof detail.value !== 'string' ||
      detail.label.trim().length === 0
    ) {
      throw new TemplateRenderError(
        `Template ${id} has an invalid detail row.`,
      );
    }
  }
  if (
    (id === 'newsletter-confirm' ||
      id === 'email-verification' ||
      id === 'data-export-ready') &&
    !context.actionUrl
  ) {
    throw new TemplateRenderError(`Template ${id} requires actionUrl.`);
  }
  if (id.startsWith('newsletter-') && !context.unsubscribeUrl) {
    throw new TemplateRenderError(`Template ${id} requires unsubscribeUrl.`);
  }
}
