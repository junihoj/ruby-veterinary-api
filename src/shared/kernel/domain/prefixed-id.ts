import { randomUUID } from 'node:crypto';

/**
 * Entity prefix → short code. The database column stays a bare UUID; the API
 * serialises it as `<prefix>_<uuid>` (e.g. `ord_9f2c...`). Prefixes are stable
 * API surface (api-specification.md §Identifiers), so names are added here and
 * never repurposed. The full catalogue grows as each context lands; the codes
 * named in the spec today are `apt_`, `ord_`, `pet_`, `rx_`, `req_`.
 */
export const ENTITY_PREFIXES = {
  user: 'usr',
  role: 'rol',
  session: 'ses',
  staffMembership: 'stm',
  clinic: 'cln',
  service: 'svc',
  staffProfile: 'stf',
  informationPage: 'inf',
  document: 'doc',
  hourException: 'hex',
  article: 'art',
  articleImage: 'aim',
  category: 'cat',
  tag: 'tag',
  newsletterSubscriber: 'nls',
  appointmentRequest: 'apt',
  intakeSubmission: 'int',
  historyUpload: 'upl',
  client: 'cli',
  pet: 'pet',
  medicalHistoryRecord: 'mhr',
  product: 'prd',
  variant: 'var',
  productCategory: 'pcat',
  productOption: 'opt',
  productOptionValue: 'optv',
  productMedia: 'mda',
  stockMovement: 'stm',
  catalogFacet: 'fct',
  staffInvitation: 'inv',
  cart: 'crt',
  cartItem: 'cit',
  order: 'ord',
  orderItem: 'oit',
  fulfilment: 'ful',
  fulfilmentEvent: 'fev',
  payment: 'pay',
  orderRefund: 'rfd',
  compositeSlot: 'csl',
  compositeSlotOption: 'cso',
  subscription: 'sub',
  downloadFile: 'dfl',
  downloadGrant: 'dgr',
  prescriptionRequest: 'rx',
  prescriptionDecision: 'rxd',
  prescriptionResponse: 'rxr',
  prescriptionAudit: 'rxa',
  notification: 'ntf',
  notificationDelivery: 'dlv',
  auditLog: 'aud',
  alert: 'alr',
  conversation: 'cnv',
  handoff: 'hof',
  inboxMessage: 'msg',
} as const;

export type EntityName = keyof typeof ENTITY_PREFIXES;

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PrefixedId {
  /** New prefixed id backed by a fresh UUID. */
  static newId(entity: EntityName): string {
    return PrefixedId.format(entity, randomUUID());
  }

  /** Attach a known UUID to its entity prefix. */
  static format(entity: EntityName, uuid: string): string {
    if (!UUID_RE.test(uuid)) {
      throw new Error(`PrefixedId.format: not a UUID: ${uuid}`);
    }
    return `${ENTITY_PREFIXES[entity]}_${uuid.toLowerCase()}`;
  }

  /** Parse a prefixed id back to its bare UUID for database use. */
  static toUuid(prefixed: string): string {
    const uuid = PrefixedId.tryToUuid(prefixed);
    if (uuid === null) {
      throw new Error(`PrefixedId: malformed identifier: ${prefixed}`);
    }
    return uuid;
  }

  /** Non-throwing parse; null when the shape is wrong. */
  static tryToUuid(prefixed: string): string | null {
    const idx = prefixed.indexOf('_');
    if (idx <= 0) return null;
    const uuid = prefixed.slice(idx + 1);
    return UUID_RE.test(uuid) ? uuid.toLowerCase() : null;
  }

  /**
   * Accepts either a prefixed id (`doc_<uuid>`) or a bare UUID — used when
   * reading an identifier back off the wire so both forms round-trip; null
   * when the value is neither.
   */
  static tryAnyToUuid(raw: string): string | null {
    const prefixed = PrefixedId.tryToUuid(raw);
    if (prefixed !== null) return prefixed;
    return UUID_RE.test(raw) ? raw.toLowerCase() : null;
  }

  /** True when the id carries the expected entity's prefix. */
  static isEntity(prefixed: string, entity: EntityName): boolean {
    return prefixed.startsWith(`${ENTITY_PREFIXES[entity]}_`);
  }
}
