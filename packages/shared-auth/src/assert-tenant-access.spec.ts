import { TenantMismatchError } from './errors';
import { assertTenantAccess } from './assert-tenant-access';

describe('assertTenantAccess', () => {
  it('ne lève rien quand les tenantId correspondent', () => {
    expect(() =>
      assertTenantAccess('tenant-1', 'tenant-1'),
    ).not.toThrow();
  });

  it('ne retourne rien en cas de succès', () => {
    expect(assertTenantAccess('tenant-1', 'tenant-1')).toBeUndefined();
  });

  it('lève TenantMismatchError quand les tenantId diffèrent', () => {
    expect(() => assertTenantAccess('tenant-1', 'tenant-2')).toThrow(
      TenantMismatchError,
    );
  });
});
