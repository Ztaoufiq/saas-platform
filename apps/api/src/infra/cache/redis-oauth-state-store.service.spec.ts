import type { Cache } from 'cache-manager';
import { RedisOAuthStateStore } from './redis-oauth-state-store.service';

describe('RedisOAuthStateStore', () => {
  let store: Map<string, unknown>;
  let setCalls: Array<{ key: string; value: unknown; ttl?: number }>;
  let cache: Cache;
  let service: RedisOAuthStateStore;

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
    service = new RedisOAuthStateStore(cache);
  });

  const expectedKeyFor = (state: string): string => `oauth:state:${state}`;

  it('sauvegarde le state sous la clé prefixed avec le TTL fourni', async () => {
    await service.save('state-1', 600_000);

    expect(setCalls).toHaveLength(1);
    expect(setCalls[0]?.key).toBe(expectedKeyFor('state-1'));
    expect(setCalls[0]?.value).toBe('state-1');
    expect(setCalls[0]?.ttl).toBe(600_000);
  });

  it('consomme un state existant une seule fois (replay refusé)', async () => {
    await service.save('state-1', 600_000);

    await expect(service.consume('state-1')).resolves.toBe(true);
    expect(store.has(expectedKeyFor('state-1'))).toBe(false);

    await expect(service.consume('state-1')).resolves.toBe(false);
  });

  it('retourne false pour un state inconnu sans appeler del', async () => {
    await expect(service.consume('unknown-state')).resolves.toBe(false);
    expect(cache.del).not.toHaveBeenCalled();
  });

  it('retourne false pour un state expiré (entrée absente du cache)', async () => {
    await service.save('state-1', 1000);
    store.delete(expectedKeyFor('state-1'));

    await expect(service.consume('state-1')).resolves.toBe(false);
    expect(cache.del).not.toHaveBeenCalled();
  });
});