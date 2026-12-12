/**
 * Fulfilment state machine (M11; commerce.md physical fulfilment).
 *
 *   ship:    pending -> packed -> shipped -> delivered
 *   pickup:  pending -> ready_for_pickup -> picked_up
 *   digital: pending -> delivered            (automatic on capture)
 *   any non-terminal -> cancelled
 *
 * Pure functions so the API, the capture path, and tests share one truth.
 */

export type FulfilmentMethod = 'ship' | 'pickup' | 'digital';

export type FulfilmentStatus =
  | 'pending'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'ready_for_pickup'
  | 'picked_up'
  | 'cancelled';

export const TERMINAL_SUCCESS: readonly FulfilmentStatus[] = [
  'delivered',
  'picked_up',
];

export const TERMINAL: readonly FulfilmentStatus[] = [
  'delivered',
  'picked_up',
  'cancelled',
];

const TRANSITIONS: Record<
  FulfilmentMethod,
  Partial<Record<FulfilmentStatus, FulfilmentStatus[]>>
> = {
  ship: {
    pending: ['packed', 'cancelled'],
    packed: ['shipped', 'cancelled'],
    shipped: ['delivered', 'cancelled'],
  },
  pickup: {
    pending: ['ready_for_pickup', 'cancelled'],
    ready_for_pickup: ['picked_up', 'cancelled'],
  },
  digital: {
    pending: ['delivered'],
  },
};

export function allowedTransitions(
  method: string,
  status: string,
): FulfilmentStatus[] {
  const byMethod = TRANSITIONS[method as FulfilmentMethod];
  if (!byMethod) return [];
  return byMethod[status as FulfilmentStatus] ?? [];
}

export function isLegalTransition(
  method: string,
  from: string,
  to: string,
): boolean {
  return allowedTransitions(method, from).includes(to as FulfilmentStatus);
}

export function isTerminal(status: string): boolean {
  return TERMINAL.includes(status as FulfilmentStatus);
}

export function isTerminalSuccess(status: string): boolean {
  return TERMINAL_SUCCESS.includes(status as FulfilmentStatus);
}

/** Statuses a staff transition may request (digital completes on capture). */
export const STAFF_TRANSITION_TARGETS: readonly FulfilmentStatus[] = [
  'packed',
  'shipped',
  'delivered',
  'ready_for_pickup',
  'picked_up',
  'cancelled',
];
