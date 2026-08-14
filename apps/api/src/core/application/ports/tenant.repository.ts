import { Tenant } from '../../domain/tenant.entity';

export interface FindTenantParams {
  tenantId: string;
}

export interface CreateTenantParams {
  name: string;
  slug: string;
}

export interface TenantRepository {
  findById(params: FindTenantParams): Promise<Tenant | null>;
  findBySlug(slug: string): Promise<Tenant | null>;
  create(params: CreateTenantParams): Promise<Tenant>;
}

export const TENANT_REPOSITORY = Symbol('TENANT_REPOSITORY');
