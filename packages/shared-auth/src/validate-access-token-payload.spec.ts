import { InvalidAccessTokenPayloadError } from './errors';
import type { AccessTokenPayload } from './types';
import { validateAccessTokenPayload } from './validate-access-token-payload';

describe('validateAccessTokenPayload', () => {
  const payload: AccessTokenPayload = {
    sub: 'user-1',
    tenantId: 'tenant-1',
    email: 'user-1@acme.test',
    role: 'member',
  };

  it('retourne l’utilisateur authentifié pour un payload complet', () => {
    expect(validateAccessTokenPayload(payload)).toEqual({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'user-1@acme.test',
      role: 'member',
    });
  });

  it('mappe sub vers id sans muter le payload source', () => {
    const user = validateAccessTokenPayload(payload);

    expect(user.id).toBe(payload.sub);
  });

  it('lève pour un payload null', () => {
    expect(() => validateAccessTokenPayload(null)).toThrow(
      InvalidAccessTokenPayloadError,
    );
  });

  it('lève pour un payload undefined', () => {
    expect(() => validateAccessTokenPayload(undefined)).toThrow(
      InvalidAccessTokenPayloadError,
    );
  });

  it('lève quand sub est manquant', () => {
    const withoutSub = {
      tenantId: 'tenant-1',
      email: 'user-1@acme.test',
      role: 'member',
    };

    expect(() => validateAccessTokenPayload(withoutSub)).toThrow(
      InvalidAccessTokenPayloadError,
    );
  });

  it('lève quand sub est une chaîne vide', () => {
    expect(() =>
      validateAccessTokenPayload({ ...payload, sub: '' }),
    ).toThrow(InvalidAccessTokenPayloadError);
  });

  it('lève quand tenantId est manquant', () => {
    const withoutTenantId = {
      sub: 'user-1',
      email: 'user-1@acme.test',
      role: 'member',
    };

    expect(() => validateAccessTokenPayload(withoutTenantId)).toThrow(
      InvalidAccessTokenPayloadError,
    );
  });

  it('lève quand tenantId est une chaîne vide', () => {
    expect(() =>
      validateAccessTokenPayload({ ...payload, tenantId: '' }),
    ).toThrow(InvalidAccessTokenPayloadError);
  });

  it('laisse passer les claims optionnels tels quels (sémantique historique)', () => {
    const user = validateAccessTokenPayload({ sub: 'u', tenantId: 't' });

    expect(user).toEqual({ id: 'u', tenantId: 't', email: undefined, role: undefined });
  });
});
