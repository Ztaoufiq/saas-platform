import { InvalidAccessTokenPayloadError } from './errors.js';
import type { AccessTokenPayload, AuthenticatedUser } from './types.js';

/**
 * Narrows an untrusted access token payload into an AuthenticatedUser.
 * Runtime behavior mirrors the historical JwtStrategy validation:
 * only the truthiness of `sub` and `tenantId` decides rejection,
 * other claims are passed through untouched.
 */
export function validateAccessTokenPayload(payload: unknown): AuthenticatedUser {
  const claims = payload as Partial<AccessTokenPayload> | null | undefined;

  if (!claims?.sub || !claims.tenantId) {
    throw new InvalidAccessTokenPayloadError();
  }

  return {
    id: claims.sub,
    tenantId: claims.tenantId,
    email: claims.email as string,
    role: claims.role as string,
  };
}
