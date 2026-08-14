import { NotFoundError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import { User, UserRole } from '../../domain/user.entity';
import { TenantRepository } from '../../application/ports/tenant.repository';
import { UserRepository } from '../../application/ports/user.repository';
import { RegisterUserUseCase } from './register-user.use-case';

describe('RegisterUserUseCase', () => {
  const tenantRepo: TenantRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    create: jest.fn(),
  };
  const userRepo: UserRepository = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    create: jest.fn(),
  };

  const useCase = new RegisterUserUseCase(userRepo, tenantRepo);

  const input = {
    tenantId: 'tenant-1',
    email: 'john@acme.com',
    displayName: 'John Doe',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('crée l’utilisateur quand le tenant existe et l’email est libre', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(
      Tenant.create({ id: 'tenant-1', name: 'Acme', slug: 'acme' }),
    );
    (userRepo.findByEmail as jest.Mock).mockResolvedValue(null);
    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: UserRole.Member,
    });
    (userRepo.create as jest.Mock).mockResolvedValue(user);

    const result = await useCase.execute(input);

    expect(result).toBe(user);
    expect(tenantRepo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
    });
    expect(userRepo.findByEmail).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      email: 'john@acme.com',
    });
    expect(userRepo.create).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: UserRole.Member,
    });
  });

  it('retourne l’utilisateur existant si l’email est déjà pris', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(
      Tenant.create({ id: 'tenant-1', name: 'Acme', slug: 'acme' }),
    );
    const existing = User.create({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: UserRole.Member,
    });
    (userRepo.findByEmail as jest.Mock).mockResolvedValue(existing);

    const result = await useCase.execute(input);

    expect(result).toBe(existing);
    expect(userRepo.create).not.toHaveBeenCalled();
  });

  it('lève NotFoundError si le tenant n’existe pas', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(NotFoundError);
    expect(userRepo.findByEmail).not.toHaveBeenCalled();
    expect(userRepo.create).not.toHaveBeenCalled();
  });
});
