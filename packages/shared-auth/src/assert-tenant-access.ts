import { TenantMismatchError } from './errors.js';

/**
 * Ensures the tenant carried by the authenticated user matches the tenant
 * targeted by the request. Pure decision: transport concerns (missing or
 * malformed headers) stay in the caller's layer.
 */
export function assertTenantAccess(
  userTenantId: string,
  requestTenantId: string,
): void {
  if (userTenantId !== requestTenantId) {
    throw new TenantMismatchError();
  }
}
