import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '@saas/shared-auth';
import type { AuthenticatedRequest } from '../tenancy/current-user.decorator';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  function createContext(
    roles: string[] | undefined,
    user?: AuthenticatedUser,
  ) {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(roles),
    } as unknown as Reflector;
    const request = { user } as AuthenticatedRequest;
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as Parameters<RolesGuard['canActivate']>[0];
    return { guard: new RolesGuard(reflector), context };
  }

  const member: AuthenticatedUser = {
    id: 'u1',
    tenantId: 'tenant-a',
    email: 'm@b.test',
    role: 'member',
  };

  it('allows routes with no @Roles metadata (undefined)', () => {
    const { guard, context } = createContext(undefined, member);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows routes where the roles metadata is an empty list', () => {
    const { guard, context } = createContext([], member);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows an owner on a roles-restricted route', () => {
    const { guard, context } = createContext(['owner', 'admin'], {
      ...member,
      role: 'owner',
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows an admin on a roles-restricted route', () => {
    const { guard, context } = createContext(['owner', 'admin'], {
      ...member,
      role: 'admin',
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects a member on a roles-restricted route', () => {
    const { guard, context } = createContext(['owner', 'admin'], member);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('fails closed when there is no authenticated user', () => {
    const { guard, context } = createContext(['owner', 'admin'], undefined);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});