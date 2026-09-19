import { ConflictError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import { TenantRepository } from '../../application/ports/tenant.repository';
import { CreateTenantUseCase } from './create-tenant.use-case';

describe('CreateTenantUseCase', () => {
  const repo: TenantRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    findByEmailDomain: jest.fn(),
    create: jest.fn(),
  };

  const useCase = new CreateTenantUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('crée un tenant quand le slug est libre', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    const tenant = Tenant.create({ id: '1', name: 'Acme', slug: 'acme' });
    (repo.create as jest.Mock).mockResolvedValue(tenant);

    const result = await useCase.execute({ name: 'Acme', slug: 'acme' });

    expect(result).toBe(tenant);
    expect(repo.findBySlug).toHaveBeenCalledWith('acme');
    expect(repo.create).toHaveBeenCalledWith({ name: 'Acme', slug: 'acme' });
  });

  it('lève un ConflictError si le slug existe déjà', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(
      Tenant.create({ id: '1', name: 'Acme', slug: 'acme' }),
    );

    await expect(
      useCase.execute({ name: 'Acme', slug: 'acme' }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.create).not.toHaveBeenCalled();
  });
});
