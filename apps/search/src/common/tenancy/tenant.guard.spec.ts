import {
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '@saas/shared-auth';
import type { AuthenticatedRequest } from './current-user.decorator';
import { TENANT_HEADER } from './tenant.decorator';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  const user = (tenantId: string): AuthenticatedUser => ({
    id: 'user-1',
    tenantId,
    email: 'a@b.test',
    role: 'member',
  });

  function createRequest(
    header?: string | string[],
    currentUser?: AuthenticatedUser,
  ): AuthenticatedRequest {
    return {
      headers: header ? { [TENANT_HEADER]: header } : {},
      user: currentUser,
    } as AuthenticatedRequest;
  }

  function createContext(request: AuthenticatedRequest) {
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as Parameters<TenantGuard['canActivate']>[0];
  }

  const guard = new TenantGuard();

  it('grants access when the header tenant matches the token tenant', () => {
    const request = createRequest(
      '11111111-1111-4111-8111-111111111111',
      user('11111111-1111-4111-8111-111111111111'),
    );

    expect(guard.canActivate(createContext(request))).toBe(true);
  });

  it('rejects a missing header', () => {
    expect(() =>
      guard.canActivate(createContext(createRequest(undefined, user('t1')))),
    ).toThrow(UnauthorizedException);
  });

  it('rejects a malformed tenant id', () => {
    expect(() =>
      guard.canActivate(
        createContext(createRequest('not-a-uuid', user('t1'))),
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects a well-formed uuid that is not version 4', () => {
    expect(() =>
      guard.canActivate(
        createContext(
          createRequest(
            '11111111-1111-1111-8111-111111111111',
            user('11111111-1111-1111-8111-111111111111'),
          ),
        ),
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects a uuid v4 variant outside [89ab]', () => {
    expect(() =>
      guard.canActivate(
        createContext(
          createRequest(
            '11111111-1111-4111-7111-111111111111',
            user('11111111-1111-4111-7111-111111111111'),
          ),
        ),
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects an array header', () => {
    expect(() =>
      guard.canActivate(
        createContext(
          createRequest(['11111111-1111-4111-8111-111111111111'], user('t1')),
        ),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('rejects a request without an authenticated user', () => {
    expect(() =>
      guard.canActivate(
        createContext(
          createRequest('11111111-1111-4111-8111-111111111111', undefined),
        ),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('rejects a tenant mismatch between the header and the JWT', () => {
    expect(() =>
      guard.canActivate(
        createContext(
          createRequest(
            '22222222-2222-4222-8222-222222222222',
            user('11111111-1111-4111-8111-111111111111'),
          ),
        ),
      ),
    ).toThrow("L'utilisateur n'appartient pas au tenant de la requête");
  });
});