import { NotFoundError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import { TenantRepository } from '../../application/ports/tenant.repository';
import { GetTenantBySlugUseCase } from './get-tenant-by-slug.use-case';

describe('GetTenantBySlugUseCase', () => {
  const repo: TenantRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    create: jest.fn(),
  };

  const useCase = new GetTenantBySlugUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retourne le tenant trouvé par slug', async () => {
    const tenant = Tenant.create({ id: '1', name: 'Acme', slug: 'acme' });
    (repo.findBySlug as jest.Mock).mockResolvedValue(tenant);

    const result = await useCase.execute('acme');

    expect(result).toBe(tenant);
    expect(repo.findBySlug).toHaveBeenCalledWith('acme');
  });

  it('lève NotFoundError si le slug est inconnu', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute('inconnu')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
