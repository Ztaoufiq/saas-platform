import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { TENANT_HEADER } from './tenant.decorator';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  const guard = new TenantGuard();

  function createContext(
    headers: Record<string, unknown>,
    user?: { tenantId: string },
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ headers, user }),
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
});
