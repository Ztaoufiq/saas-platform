import type { Cache } from 'cache-manager';
import type { AuthResult } from '../../core/application/ports/auth-result';
import { OAuthExchangeService } from './oauth-exchange.service';

describe('OAuthExchangeService', () => {
  let store: Map<string, AuthResult>;
  let cache: Cache;
  let service: OAuthExchangeService;

  const authResult: AuthResult = {
    accessToken: 'jwt-token',
    expiresIn: 900,
    refreshToken: 'opaque-refresh-token',
    refreshExpiresIn: 604_800,
    user: {
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      role: 'member',
    },
  };

  beforeEach(() => {
    store = new Map();
    cache = {
      get: jest.fn(async (key: string) => store.get(key)),
      set: jest.fn(async (key: string, value: AuthResult) => {
        store.set(key, value);
      }),
      del: jest.fn(async (key: string) => {
        store.delete(key);
      }),
    } as unknown as Cache;
    service = new OAuthExchangeService(cache);
  });

  it('crée un code non vide consommable une fois', async () => {
    const code = await service.create(authResult);

    expect(code).not.toBe('');
    await expect(service.consume(code)).resolves.toEqual(authResult);
  });

  it('retourne null pour un code inconnu', async () => {
    await expect(service.consume('inconnu')).resolves.toBeNull();
  });

  it('ne consomme un code qu’une seule fois', async () => {
    const code = await service.create(authResult);

    await expect(service.consume(code)).resolves.toEqual(authResult);
    await expect(service.consume(code)).resolves.toBeNull();
  });
});
