import { ExecutionContext, Logger, UnauthorizedException } from '@nestjs/common';
import { TENANT_HEADER } from './tenant.decorator';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  const guard = new TenantGuard();

  function createContext(
    headers: Record<string, unknown>,
    user?: { id?: string; tenantId: string },
    requestExtras?: Record<string, unknown>,
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ headers, user, ...requestExtras }),
      }),
    } as unknown as ExecutionContext;
  }

  it('autorise quand le header correspond au tenantId du JWT', () => {
    const context = createContext(
      { [TENANT_HEADER]: 'tenant-1' },
      { tenantId: 'tenant-1' },
    );

    expect(guard.canActivate(context)).toBe(true);
  });

  it('lève UnauthorizedException si le header est manquant', () => {
    const context = createContext({}, { tenantId: 'tenant-1' });

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('lève UnauthorizedException si le header diffère du tenantId du JWT', () => {
    const context = createContext(
      { [TENANT_HEADER]: 'tenant-2' },
      { tenantId: 'tenant-1' },
    );

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('lève UnauthorizedException si le header est un tableau', () => {
    const context = createContext(
      { [TENANT_HEADER]: ['tenant-1', 'tenant-2'] },
      { tenantId: 'tenant-1' },
    );

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('lève UnauthorizedException si request.user est absent (fail-closed)', () => {
    const context = createContext({ [TENANT_HEADER]: 'tenant-1' });

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('logs tenant mismatch attempt with security context', () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const context = createContext(
      { [TENANT_HEADER]: 'tenant-2' },
      { id: 'user-1', tenantId: 'tenant-1' },
      { correlationId: 'corr-123' },
    );

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);

    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        userTenantId: 'tenant-1',
        requestedTenantId: 'tenant-2',
        correlationId: 'corr-123',
      }),
    );

    warnSpy.mockRestore();
  });
});
