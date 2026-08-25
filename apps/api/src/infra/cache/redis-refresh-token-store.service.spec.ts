import type { Cache } from 'cache-manager';
import { createHash } from 'node:crypto';
import {
  generateRefreshToken,
  RedisRefreshTokenStore,
} from './redis-refresh-token-store.service';

describe('RedisRefreshTokenStore', () => {
  let store: Map<string, unknown>;
  let setCalls: Array<{ key: string; value: unknown; ttl?: number }>;
  let cache: Cache;
  let service: RedisRefreshTokenStore;

  const data = { userId: 'user-1', tenantId: 'tenant-1' };

  beforeEach(() => {
    store = new Map();
    setCalls = [];
    cache = {
      get: jest.fn(async (key: string) => store.get(key)),
      set: jest.fn(async (key: string, value: unknown, ttl?: number) => {
        setCalls.push({ key, value, ttl });
        store.set(key, value);
      }),
      del: jest.fn(async (key: string) => {
        store.delete(key);
      }),
    } as unknown as Cache;
    service = new RedisRefreshTokenStore(cache);
  });

  const expectedKeyFor = (token: string): string =>
    `auth:refresh:${createHash('sha256').update(token).digest('hex')}`;

  it('génère un token opaque base64url de 43 caractères', () => {
    const token = generateRefreshToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const other = generateRefreshToken();
    expect(other).not.toBe(token);
  });

  it('sauvegarde sous la clé hashée sha256 avec le TTL fourni', async () => {
    const token = generateRefreshToken();

    await service.save(token, data, 604_800_000);

    expect(setCalls).toHaveLength(1);
    expect(setCalls[0]?.key).toBe(expectedKeyFor(token));
    expect(setCalls[0]?.value).toEqual(data);
    expect(setCalls[0]?.ttl).toBe(604_800_000);
  });

  it('ne stocke jamais le token brut en clé ni en valeur', async () => {
    const token = 'raw-secret-token-value';

    await service.save(token, data, 1000);

    for (const call of setCalls) {
      expect(call.key).not.toContain(token);
      expect(JSON.stringify(call.value)).not.toContain(token);
    }
  });

  it('consomme un token existant puis supprime l’entrée', async () => {
    const token = generateRefreshToken();
    await service.save(token, data, 1000);

    await expect(service.consume(token)).resolves.toEqual(data);
    expect(store.has(expectedKeyFor(token))).toBe(false);
  });

  it('retourne null pour un token inconnu sans appeler del', async () => {
    await expect(service.consume(generateRefreshToken())).resolves.toBeNull();
    expect(cache.del).not.toHaveBeenCalled();
  });

  it('est à usage unique : la seconde consommation échoue', async () => {
    const token = generateRefreshToken();
    await service.save(token, data, 1000);

    await expect(service.consume(token)).resolves.toEqual(data);
    await expect(service.consume(token)).resolves.toBeNull();
  });

  it('révoque un token existant et retourne true', async () => {
    const token = generateRefreshToken();
    await service.save(token, data, 1000);

    await expect(service.revoke(token)).resolves.toBe(true);
    await expect(service.consume(token)).resolves.toBeNull();
  });

  it('retourne false à la révocation d’un token inconnu', async () => {
    await expect(service.revoke(generateRefreshToken())).resolves.toBe(false);
  });
});
