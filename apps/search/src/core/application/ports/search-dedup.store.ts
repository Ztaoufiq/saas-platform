export interface SearchDedupStore {
  /**
   * Atomically registers the eventId as processed. Resolves `true` when the
   * event was NOT seen before (first delivery) and `false` when it is a
   * replay (already processed by a previous attempt).
   */
  checkAndMark(eventId: string): Promise<boolean>;
}

export const SEARCH_DEDUP_STORE = Symbol('SEARCH_DEDUP_STORE');