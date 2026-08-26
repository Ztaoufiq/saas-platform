import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ForbiddenError } from '../../core/errors/domain-error';

import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function createContext(user?: { role?: string }): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
    } as unknown as ExecutionContext;
  }

  it('allows access when no @Roles() metadata is present', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

    const context = createContext({ role: 'member' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows access when @Roles() metadata is an empty array', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([]);

    const context = createContext({ role: 'member' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows access when user role is in the required roles', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['owner', 'admin']);

    const context = createContext({ role: 'admin' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows access for owner role', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['owner', 'admin']);

    const context = createContext({ role: 'owner' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws ForbiddenError when user role is not in the required roles', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['owner', 'admin']);

    const context = createContext({ role: 'member' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it('throws ForbiddenError when user has no role', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['owner', 'admin']);

    const context = createContext({ role: undefined });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it('throws ForbiddenError when user is undefined', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['owner', 'admin']);

    const context = createContext(undefined);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it('includes the correct error message', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['owner']);

    const context = createContext({ role: 'member' });
    try {
      guard.canActivate(context);
      fail('Expected ForbiddenError to be thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).message).toBe(
        'Admin or owner role required for platform overview',
      );
      expect((error as ForbiddenError).code).toBe('Analytics.FORBIDDEN');
    }
  });
});
