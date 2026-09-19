import { NotFoundError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import { TenantRepository } from '../../application/ports/tenant.repository';
import { GetTenantUseCase } from './get-tenant.use-case';

describe('GetTenantUseCase', () => {
  const repo: TenantRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    findByEmailDomain: jest.fn(),
    create: jest.fn(),
  };

  const useCase = new GetTenantUseCase(repo);

  it('retourne le tenant trouvé', async () => {
    const tenant = Tenant.create({ id: '1', name: 'Acme', slug: 'acme' });
    (repo.findById as jest.Mock).mockResolvedValue(tenant);

    await expect(useCase.execute('1')).resolves.toBe(tenant);
  });

  it('lève NotFoundError si le tenant est introuvable', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute('inconnu')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
