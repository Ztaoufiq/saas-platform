import { ConflictError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import type { TenantRepository } from '../ports/tenant.repository';

export class CreateTenantUseCase {
  constructor(private readonly tenantRepository: TenantRepository) {}

  async execute(input: { name: string; slug: string }): Promise<Tenant> {
    const existing = await this.tenantRepository.findBySlug(input.slug);
    if (existing) {
      throw new ConflictError('Tenant', `slug "${input.slug}" déjà utilisé`);
    }

    const tenant = Tenant.create(input);
    return this.tenantRepository.save(tenant);
  }
}
