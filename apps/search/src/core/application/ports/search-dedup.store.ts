export interface SearchDedupStore {
  /**
   * Atomically registers the eventId as processed. Resolves `true` when the
   * event was NOT seen before (first delivery) and `false` when it is a
   * replay (already processed by a previous attempt).
   *
   * Implementers MUST set a TTL on the marker (default 7 days): it bounds the
   * crash-window between this call and a successful upsert, so an orphaned
   * mark expires instead of permanently suppressing a redelivery.
   */
  checkAndMark(eventId: string): Promise<boolean>;

  /**
   * Removes the processed marker (best-effort). Used to roll back the dedup
   * mark when enrichment/indexing fails after checkAndMark succeeded, so a
   * worker retry can process the event again (at-least-once semantics).
   */
  unmark(eventId: string): Promise<void>;
}

export const SEARCH_DEDUP_STORE = Symbol('SEARCH_DEDUP_STORE');