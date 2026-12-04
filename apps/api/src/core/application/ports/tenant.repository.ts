import { Tenant } from '../../domain/tenant.entity';

export interface FindTenantParams {
  tenantId: string;
}

export interface TenantRepository {
  findById(params: FindTenantParams): Promise<Tenant | null>;
  findBySlug(slug: string): Promise<Tenant | null>;
  /** Searches by normalized email domain (exact match on the stored value). */
  findByEmailDomain(emailDomain: string): Promise<Tenant | null>;
  /** Insert-only: a tenant is immutable once created. */
  save(tenant: Tenant): Promise<Tenant>;
}

export const TENANT_REPOSITORY = Symbol('TENANT_REPOSITORY');
