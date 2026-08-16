import type { UserRepository } from '../ports/user.repository';
import { User, UserRole } from '../../domain/user.entity';
import { ListUsersUseCase } from './list-users.use-case';

describe('ListUsersUseCase', () => {
  const repo: UserRepository = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    create: jest.fn(),
    countByTenant: jest.fn(),
    list: jest.fn(),
    updateRole: jest.fn(),
    delete: jest.fn(),
  };

  const useCase = new ListUsersUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retourne les utilisateurs du tenant', async () => {
    const user = User.create({
      id: '1',
      tenantId: 'tenant-a',
      email: 'alice@acme.test',
      displayName: 'Alice',
      role: UserRole.Owner,
    });
    (repo.list as jest.Mock).mockResolvedValue([user]);

    const result = await useCase.execute({ tenantId: 'tenant-a' });

    expect(result).toEqual([user]);
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a' });
  });

  it('retourne une liste vide quand le tenant n’a aucun utilisateur', async () => {
    (repo.list as jest.Mock).mockResolvedValue([]);

    await expect(useCase.execute({ tenantId: 'tenant-a' })).resolves.toEqual([]);
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a' });
  });
});
