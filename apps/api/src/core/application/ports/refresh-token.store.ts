export interface RefreshTokenPayloadData {
  userId: string;
  tenantId: string;
}

export interface RefreshTokenStore {
  /**
   * Stores the hashed token with its payload and time-to-live.
   * Implementations own the hashing scheme; callers pass the raw token.
   */
  save(token: string, data: RefreshTokenPayloadData, ttlMs: number): Promise<void>;

  /**
   * One-time read: returns the payload then immediately deletes the entry
   * (consume-and-delete, enabling rotation semantics). Returns null when the
   * token is unknown, already consumed or expired.
   */
  consume(token: string): Promise<RefreshTokenPayloadData | null>;

  /** Deletes the token if present. Returns true only when it existed. */
  revoke(token: string): Promise<boolean>;
}

export const REFRESH_TOKEN_STORE = Symbol('REFRESH_TOKEN_STORE');
