import { NotFoundError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import type { TenantRepository } from '../ports/tenant.repository';

export class GetTenantBySlugUseCase {
  constructor(private readonly tenantRepository: TenantRepository) {}

  async execute(slug: string): Promise<Tenant> {
    const tenant = await this.tenantRepository.findBySlug(slug);
    if (!tenant) {
      throw new NotFoundError('Tenant', slug);
    }
    return tenant;
  }
}
