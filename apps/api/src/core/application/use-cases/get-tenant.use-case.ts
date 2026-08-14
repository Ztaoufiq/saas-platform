import { NotFoundError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import type { TenantRepository } from '../ports/tenant.repository';

export class GetTenantUseCase {
  constructor(private readonly tenantRepository: TenantRepository) {}

  async execute(tenantId: string): Promise<Tenant> {
    const tenant = await this.tenantRepository.findById({ tenantId });
    if (!tenant) {
      throw new NotFoundError('Tenant', tenantId);
    }
    return tenant;
  }
}
