import {
  BadRequestException,
  ExecutionContext,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { TENANT_HEADER } from './tenant.decorator';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  const TENANT_A = '11111111-1111-4111-8111-111111111111';
  const TENANT_B = '22222222-2222-4222-8222-222222222222';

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
      { [TENANT_HEADER]: TENANT_A },
      { tenantId: TENANT_A },
    );

    expect(guard.canActivate(context)).toBe(true);
  });

  it('lève UnauthorizedException si le header est manquant', () => {
    const context = createContext({}, { tenantId: TENANT_A });

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('lève UnauthorizedException si le header diffère du tenantId du JWT', () => {
    const context = createContext(
      { [TENANT_HEADER]: TENANT_B },
      { tenantId: TENANT_A },
    );

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('lève UnauthorizedException si le header est un tableau', () => {
    const context = createContext(
      { [TENANT_HEADER]: [TENANT_A, TENANT_B] },
      { tenantId: TENANT_A },
    );

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('lève BadRequestException si le header n’est pas un uuid v4', () => {
    for (const invalid of ['tenant-a', '../etc', '11111111-1111-4111']) {
      const context = createContext(
        { [TENANT_HEADER]: invalid },
        { tenantId: TENANT_A },
      );

      expect(() => guard.canActivate(context)).toThrow(BadRequestException);
    }
  });

  it('lève UnauthorizedException si request.user est absent (fail-closed)', () => {
    const context = createContext({ [TENANT_HEADER]: TENANT_A });

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('logs tenant mismatch attempt with security context', () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const context = createContext(
      { [TENANT_HEADER]: TENANT_B },
      { id: 'user-1', tenantId: TENANT_A },
      { correlationId: 'corr-123' },
    );

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);

    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        userTenantId: TENANT_A,
        requestedTenantId: TENANT_B,
        correlationId: 'corr-123',
      }),
    );

    warnSpy.mockRestore();
  });
});
