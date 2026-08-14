import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { randomUUID } from 'node:crypto';
import type { AuthResult } from '../../core/application/ports/auth-result';

export const OAUTH_EXCHANGE_TTL_MS = 60_000; // 1 minute

@Injectable()
export class OAuthExchangeService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  /** Crée un code à usage unique lié à un AuthResult. */
  async create(result: AuthResult): Promise<string> {
    const code = randomUUID();
    await this.cache.set(`oauth:exchange:${code}`, result, OAUTH_EXCHANGE_TTL_MS);
    return code;
  }

  /** Consomme un code (lecture + suppression immédiate). Retourne null si inconnu/expiré. */
  async consume(code: string): Promise<AuthResult | null> {
    const key = `oauth:exchange:${code}`;
    const result = await this.cache.get<AuthResult>(key);
    if (result) await this.cache.del(key);
    return result ?? null;
  }
}
