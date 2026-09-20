import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ForbiddenError } from '../../core/errors/domain-error';

import { PlatformAdminGuard } from './platform-admin.guard';

describe('PlatformAdminGuard', () => {
  let config: { get: jest.Mock };
  let guard: PlatformAdminGuard;

  beforeEach(() => {
    config = { get: jest.fn() };
    guard = new PlatformAdminGuard(config as unknown as ConfigService);
  });

  function createContext(user?: { email?: string; role?: string }): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
    } as unknown as ExecutionContext;
  }

  it('allows access for an allowlisted platform admin email', () => {
    config.get.mockReturnValue(['admin@acme.com']);

    const context = createContext({ email: 'admin@acme.com' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it.each(['owner', 'admin'])(
    'rejects a tenant %s (tenant roles must not grant platform access)',
    (role) => {
      config.get.mockReturnValue(['admin@acme.com']);

      const context = createContext({ email: 'owner@acme.test', role });
      expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
    },
  );

  it('normalizes case between the JWT email and the allowlist', () => {
    config.get.mockReturnValue(['admin@acme.com']);

    const context = createContext({ email: 'Admin@Acme.com' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('grants access on the allowlisted email regardless of the tenant role (owner with allowlisted email)', () => {
    config.get.mockReturnValue(['admin@acme.com']);

    const context = createContext({ email: 'admin@acme.com', role: 'owner' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('fails closed when the allowlist is empty (env not configured)', () => {
    config.get.mockReturnValue([]);

    const context = createContext({ email: 'admin@acme.com' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it('fails closed when request.user is absent', () => {
    config.get.mockReturnValue(['admin@acme.com']);

    const context = createContext(undefined);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it('fails closed when the user has no email', () => {
    config.get.mockReturnValue(['admin@acme.com']);

    const context = createContext({});
    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it('throws ForbiddenError with the Analytics.FORBIDDEN code', () => {
    config.get.mockReturnValue([]);

    const context = createContext({ email: 'admin@acme.com' });
    try {
      guard.canActivate(context);
      fail('Expected ForbiddenError to be thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).message).toBe(
        'Platform admin role required for platform overview',
      );
      expect((error as ForbiddenError).code).toBe('Analytics.FORBIDDEN');
    }
  });
});