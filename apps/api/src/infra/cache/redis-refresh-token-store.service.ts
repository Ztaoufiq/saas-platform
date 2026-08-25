import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { createHash, randomBytes } from 'node:crypto';
import type {
  RefreshTokenPayloadData,
  RefreshTokenStore,
} from '../../core/application/ports/refresh-token.store';

const REFRESH_TOKEN_KEY_PREFIX = 'auth:refresh:';
const REFRESH_TOKEN_BYTES = 32;

/**
 * Generates an opaque refresh token (not a JWT): 256 bits of entropy,
 * base64url-encoded so it is cookie-safe. The value only ever travels to the
 * client and back — its meaning lives exclusively in this store.
 */
export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

@Injectable()
export class RedisRefreshTokenStore implements RefreshTokenStore {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async save(
    token: string,
    data: RefreshTokenPayloadData,
    ttlMs: number,
  ): Promise<void> {
    await this.cache.set(this.buildKey(token), data, ttlMs);
  }

  async consume(token: string): Promise<RefreshTokenPayloadData | null> {
    const key = this.buildKey(token);
    const data = await this.cache.get<RefreshTokenPayloadData>(key);
    if (!data) return null;
    await this.cache.del(key);
    return data ?? null;
  }

  async revoke(token: string): Promise<boolean> {
    const key = this.buildKey(token);
    const existing = await this.cache.get<RefreshTokenPayloadData>(key);
    if (!existing) return false;
    await this.cache.del(key);
    return true;
  }

  // Only the SHA-256 digest ever reaches Redis: a dump of the store leaks
  // nothing replayable.
  private buildKey(token: string): string {
    const digest = createHash('sha256').update(token).digest('hex');
    return `${REFRESH_TOKEN_KEY_PREFIX}${digest}`;
  }
}
