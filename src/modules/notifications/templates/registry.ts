import { TEMPLATE_IDS, type TemplateId } from './contexts';

export interface TemplateDefinition {
  id: TemplateId;
  /** Marketing mail is subject to notifications.suppressions. */
  marketing: boolean;
  /** Newsletter mail carries RFC 8058 List-Unsubscribe headers. */
  newsletter: boolean;
}

const NEWSLETTER_IDS = new Set<TemplateId>([
  'newsletter-confirm',
  'newsletter-welcome',
]);

export const TEMPLATE_DEFINITIONS: Record<TemplateId, TemplateDefinition> =
  Object.fromEntries(
    TEMPLATE_IDS.map((id) => [
      id,
      {
        id,
        marketing: id === 'newsletter-welcome',
        newsletter: NEWSLETTER_IDS.has(id),
      },
    ]),
  ) as Record<TemplateId, TemplateDefinition>;

export function templateDefinition(id: TemplateId): TemplateDefinition {
  return TEMPLATE_DEFINITIONS[id];
}

export function isTemplateId(value: string): value is TemplateId {
  return (TEMPLATE_IDS as readonly string[]).includes(value);
}
