import type { UserRepository } from '../ports/user.repository';
import { User, UserRole } from '../../domain/user.entity';
import { ListUsersUseCase } from './list-users.use-case';

describe('ListUsersUseCase', () => {
  const repo: UserRepository = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    save: jest.fn(),
    countByTenant: jest.fn(),
    countOwnersByTenant: jest.fn(),
    list: jest.fn(),
    delete: jest.fn(),
  };

  const useCase = new ListUsersUseCase(repo);

  const user = User.create({
    id: '1',
    tenantId: 'tenant-a',
    email: 'alice@acme.test',
    displayName: 'Alice',
    role: UserRole.Owner,
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retourne la page d’utilisateurs du tenant', async () => {
    (repo.list as jest.Mock).mockResolvedValue({
      items: [user],
      nextCursor: null,
    });

    const result = await useCase.execute({ tenantId: 'tenant-a', limit: 20 });

    expect(result).toEqual({ items: [user], nextCursor: null });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 20 });
  });

  it('borne la limite entre 1 et 100 (défense en profondeur)', async () => {
    (repo.list as jest.Mock).mockResolvedValue({ items: [], nextCursor: null });

    await useCase.execute({ tenantId: 'tenant-a', limit: 500 });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 100 });

    await useCase.execute({ tenantId: 'tenant-a', limit: 0 });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 1 });
  });

  it('retourne une page vide quand le tenant n’a aucun utilisateur', async () => {
    (repo.list as jest.Mock).mockResolvedValue({ items: [], nextCursor: null });

    await expect(
      useCase.execute({ tenantId: 'tenant-a', limit: 20 }),
    ).resolves.toEqual({ items: [], nextCursor: null });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 20 });
  });
});
