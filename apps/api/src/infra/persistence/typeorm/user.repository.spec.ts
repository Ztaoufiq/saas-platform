import type { Repository } from 'typeorm';
import { ConflictError, NotFoundError } from '../../../core/errors/domain-error';
import { User } from '../../../core/domain/user.entity';
import { TransactionContextStorage } from './transaction-context';
import { TypeOrmUserRepository } from './user.repository';
import { UserEntity, UserRoleColumn } from './user.entity';

const baseRow = (overrides: Partial<UserEntity> = {}): UserEntity =>
  ({
    id: 'user-1',
    tenantId: 'tenant-a',
    email: 'john@acme.com',
    displayName: 'John Doe',
    role: UserRoleColumn.Member,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    version: 1,
    ...overrides,
  }) as UserEntity;

describe('TypeOrmUserRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    find: jest.Mock;
    count: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmUserRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmUserRepository(
      repoMock as unknown as Repository<UserEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  it('inserts when version is 0 and returns the persisted domain entity', async () => {
    repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'user-1' }] });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));

    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-a',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'member' as any,
    });
    const result = await repository.save(user);

    expect(repoMock.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-a', version: 1 }),
    );
    expect(result).toBeInstanceOf(User);
    expect(result.version).toBe(1);
  });

  it('updates with a tenant-scoped, version-scoped criteria', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-a',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'admin' as any,
      version: 1,
    });
    user.role = 'admin' as any;
    user.updatedAt = new Date();
    const result = await repository.save(user);

    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'user-1', tenantId: 'tenant-a', version: 1 },
      expect.objectContaining({ version: 2 }),
    );
    expect(result.version).toBe(2);
  });

  it('rejects with ConflictError on an optimistic lock mismatch', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });

    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-a',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'member' as any,
      version: 1,
    });

    await expect(repository.save(user)).rejects.toBeInstanceOf(ConflictError);
    expect(repoMock.findOne).not.toHaveBeenCalled();
  });

  it('rejects with NotFoundError when the reloaded row is missing', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(null);

    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-a',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'member' as any,
      version: 1,
    });

    await expect(repository.save(user)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('findById is tenant-scoped', async () => {
    repoMock.findOne.mockResolvedValue(baseRow());

    const result = await repository.findById({
      tenantId: 'tenant-a',
      id: 'user-1',
    });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1', tenantId: 'tenant-a' },
    });
    expect(result?.id).toBe('user-1');
  });

  it('returns null when findById does not match the tenant', async () => {
    repoMock.findOne.mockResolvedValue(null);

    const result = await repository.findById({
      tenantId: 'tenant-b',
      id: 'user-1',
    });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1', tenantId: 'tenant-b' },
    });
    expect(result).toBeNull();
  });

  it('findByEmail is tenant-scoped', async () => {
    repoMock.findOne.mockResolvedValue(baseRow());

    await repository.findByEmail({
      tenantId: 'tenant-a',
      email: 'john@acme.com',
    });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { email: 'john@acme.com', tenantId: 'tenant-a' },
    });
  });

  it('delete is tenant-scoped', async () => {
    await repository.delete({ tenantId: 'tenant-a', id: 'user-1' });

    expect(repoMock.delete).toHaveBeenCalledWith({
      id: 'user-1',
      tenantId: 'tenant-a',
    });
  });

  it('countByTenant filters by tenantId', async () => {
    repoMock.count.mockResolvedValue(3);

    const result = await repository.countByTenant({ tenantId: 'tenant-a' });

    expect(repoMock.count).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a' },
    });
    expect(result).toBe(3);
  });

  it('countOwnersByTenant filters by tenantId and role owner', async () => {
    repoMock.count.mockResolvedValue(2);

    const result = await repository.countOwnersByTenant({ tenantId: 'tenant-a' });

    expect(repoMock.count).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a', role: UserRoleColumn.Owner },
    });
    expect(result).toBe(2);
  });

  it('reloads the saved row tenant-scoped after an optimistic update', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-a',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'admin' as any,
      version: 1,
    });
    user.updatedAt = new Date();
    await repository.save(user);

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1', tenantId: 'tenant-a' },
    });
  });

  it('exposes USER.CONFLICT without leaking identifiers on a lock mismatch', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });

    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-a',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'member' as any,
      version: 1,
    });

    const error = await repository.save(user).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toMatchObject({
      code: 'USER.CONFLICT',
      message: 'Conflit USER : modification concurrente détectée',
    });
    expect((error as Error).message).not.toContain('user-1');
    expect((error as Error).message).not.toContain('tenant-a');
    expect(repoMock.findOne).not.toHaveBeenCalled();
  });
});
