/**
 * Public API of the CareMessaging context (§6.1). Other modules depend only on
 * this abstract port, bound to the concrete facade with `useExisting` (§3).
 *
 * M1: shape only - methods arrive with the owning context's phase. Schema: messaging.
 * Consumers: operations (dashboard counts; shared inbox lives in this context).
 */

export interface HandoffCounts {
  /** Open handoffs in `requested` or `claimed`. */
  active: number;
  /** Open handoffs nobody has claimed yet. */
  unclaimed: number;
}

export abstract class CareMessagingFacadePort {
  /** M10 dashboard: open/unclaimed handoff counts. */
  abstract getHandoffCounts(): Promise<HandoffCounts>;
}
