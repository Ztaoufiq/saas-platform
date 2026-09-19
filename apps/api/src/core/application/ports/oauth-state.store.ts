/**
 * Default time-to-live for an OAuth anti-CSRF state parameter (10 minutes).
 * Kept on the port so the value stays framework-free and configurable in one
 * place; no dedicated environment variable is introduced.
 */
export const OAUTH_STATE_TTL_MS = 10 * 60_000;

export interface OAuthStateStore {
  /** Persists a one-time OAuth state with a time-to-live. */
  save(state: string, ttlMs: number): Promise<void>;

  /**
   * One-time read: deletes the entry and returns true only when the state
   * existed (not expired, not already consumed). Returns false otherwise.
   */
  consume(state: string): Promise<boolean>;
}

export const OAUTH_STATE_STORE = Symbol('OAUTH_STATE_STORE');