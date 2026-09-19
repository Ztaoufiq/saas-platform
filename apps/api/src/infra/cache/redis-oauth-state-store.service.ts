import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import type { OAuthStateStore } from '../../core/application/ports/oauth-state.store';

const OAUTH_STATE_KEY_PREFIX = 'oauth:state:';

/**
 * One-time OAuth state store backed by the shared cache (Redis in
 * production). The state itself is a high-entropy random UUID used as both key
 * and value, mirroring the OAuth exchange code store. The value is never
 * logged anywhere.
 */
@Injectable()
export class RedisOAuthStateStore implements OAuthStateStore {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async save(state: string, ttlMs: number): Promise<void> {
    await this.cache.set(this.buildKey(state), state, ttlMs);
  }

  async consume(state: string): Promise<boolean> {
    // TOCTOU: the GET then DEL is not atomic — two concurrent requests can both
    // read the state before either deletes it. An atomic GETDEL (Redis >= 6.2)
    // would be preferable. Not exploitable for login-CSRF: the state is useless
    // without the matching httpOnly cookie.
    const key = this.buildKey(state);
    const existing = await this.cache.get<string>(key);
    if (!existing) return false;
    await this.cache.del(key);
    return true;
  }

  private buildKey(state: string): string {
    return `${OAUTH_STATE_KEY_PREFIX}${state}`;
  }
}