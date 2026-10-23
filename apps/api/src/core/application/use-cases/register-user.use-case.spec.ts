import { NotFoundError } from '../../errors/domain-error';
import { Tenant } from '../../domain/tenant.entity';
import { User, UserRole } from '../../domain/user.entity';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../../application/ports/domain-event-publisher';
import type { TransactionManager } from '../../application/ports/transaction-manager';
import { RegisterUserUseCase } from './register-user.use-case';

describe('RegisterUserUseCase', () => {
  const tenantRepo: any = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    findByEmailDomain: jest.fn(),
    create: jest.fn(),
    resolveForEmail: jest.fn(),
  };
  const userRepo: any = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    save: jest.fn(),
    countByTenant: jest.fn(),
    countOwnersByTenant: jest.fn(),
    list: jest.fn(),
    delete: jest.fn(),
  };
  const domainEventPublisher: DomainEventPublisher = {
    publish: jest.fn(),
  };
  const transactionManager: TransactionManager = {
    runInTransaction: jest.fn((fn) => fn({})),
  };

  const useCase = new RegisterUserUseCase(
    userRepo as any,
    tenantRepo as any,
    domainEventPublisher as any,
    transactionManager as any,
  );

  const input = {
    tenantId: 'tenant-1',
    email: 'john@acme.com',
    displayName: 'John Doe',
  };

  const tenant = Tenant.create({
    id: 'tenant-1',
    name: 'Acme',
    slug: 'acme',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('crée le premier utilisateur du tenant en tant que owner', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(tenant);
    (userRepo.findByEmail as jest.Mock).mockResolvedValue(null);
    (userRepo.countByTenant as jest.Mock).mockResolvedValue(0);
    (userRepo.save as jest.Mock).mockImplementation(async (u) => u);

    const result = await useCase.execute(input);

    expect(result).toBeDefined();
    expect(tenantRepo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
    });
    expect(userRepo.findByEmail).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      email: 'john@acme.com',
    });
    expect(userRepo.countByTenant).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
    });
    expect(userRepo.save).toHaveBeenCalled();
    expect(domainEventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith({
      type: DOMAIN_EVENT_TYPES.USER_REGISTERED,
      tenantId: 'tenant-1',
      occurredAt: expect.any(String),
      payload: {
        userId: expect.any(String),
        email: 'john@acme.com',
        role: UserRole.Owner,
      },
    });
  });

  it('crée les utilisateurs suivants en tant que member', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(tenant);
    (userRepo.findByEmail as jest.Mock).mockResolvedValue(null);
    (userRepo.countByTenant as jest.Mock).mockResolvedValue(1);
    (userRepo.save as jest.Mock).mockImplementation(async (u) => u);

    const result = await useCase.execute(input);

    expect(result).toBeDefined();
    expect(userRepo.save).toHaveBeenCalled();
    expect(domainEventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith({
      type: DOMAIN_EVENT_TYPES.USER_REGISTERED,
      tenantId: 'tenant-1',
      occurredAt: expect.any(String),
      payload: {
        userId: expect.any(String),
        email: 'john@acme.com',
        role: UserRole.Member,
      },
    });
  });

  it('retourne l’utilisateur existant si l’email est déjà pris', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(tenant);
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
    expect(userRepo.countByTenant).not.toHaveBeenCalled();
    expect(userRepo.save).not.toHaveBeenCalled();
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });

  it('lève NotFoundError si le tenant n’existe pas', async () => {
    (tenantRepo.findById as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(NotFoundError);
    expect(userRepo.findByEmail).not.toHaveBeenCalled();
    expect(userRepo.countByTenant).not.toHaveBeenCalled();
    expect(userRepo.save).not.toHaveBeenCalled();
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });
});
