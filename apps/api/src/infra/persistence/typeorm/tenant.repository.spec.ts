import { QueryFailedError, type Repository } from 'typeorm';
import { Tenant } from '../../../core/domain/tenant.entity';
import { isUniqueViolation } from '../../../core/domain/tenant-resolver';
import {
  ConflictError,
  NotFoundError,
} from '../../../core/errors/domain-error';
import { TenantEntity } from './tenant.entity';
import { TypeOrmTenantRepository } from './tenant.repository';
import { TransactionContextStorage } from './transaction-context';

const baseRow = (overrides: Partial<TenantEntity> = {}): TenantEntity =>
  ({
    id: 'tenant-1',
    name: 'Acme',
    slug: 'acme',
    emailDomain: 'acme.com',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as TenantEntity;

const queryFailed = (code: string): QueryFailedError => {
  const driverError = Object.assign(new Error('db error'), { code });
  return new QueryFailedError('query', [], driverError);
};

describe('TypeOrmTenantRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    insert: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmTenantRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      insert: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmTenantRepository(
      repoMock as unknown as Repository<TenantEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  const tenant = (emailDomain: string | null = 'acme.com'): Tenant =>
    Tenant.create({
      id: 'tenant-1',
      name: 'Acme',
      slug: 'acme',
      emailDomain,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

  describe('save', () => {
    it('inserts the tenant and returns the persisted domain entity', async () => {
      repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'tenant-1' }] });
      repoMock.findOne.mockResolvedValue(baseRow());

      const result = await repository.save(tenant());

      expect(repoMock.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'tenant-1',
          name: 'Acme',
          slug: 'acme',
          emailDomain: 'acme.com',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
      );
      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { id: 'tenant-1' },
      });
      expect(result).toBeInstanceOf(Tenant);
      expect(result).toMatchObject({
        id: 'tenant-1',
        name: 'Acme',
        slug: 'acme',
        emailDomain: 'acme.com',
      });
    });

    it('inserts a null email domain for anonymous tenants', async () => {
      repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'tenant-1' }] });
      repoMock.findOne.mockResolvedValue(baseRow({ emailDomain: null }));

      await repository.save(tenant(null));

      expect(repoMock.insert).toHaveBeenCalledWith(
        expect.objectContaining({ emailDomain: null }),
      );
    });

    it('uses the ambient transaction manager when one is active', async () => {
      const ambientRepo = {
        insert: jest.fn().mockResolvedValue({ identifiers: [{ id: 'tenant-1' }] }),
        findOne: jest.fn().mockResolvedValue(baseRow()),
      };
      contextMock.getActiveManager.mockReturnValue({
        getRepository: jest.fn().mockReturnValue(ambientRepo),
      });

      await repository.save(tenant());

      expect(ambientRepo.insert).toHaveBeenCalled();
      expect(ambientRepo.findOne).toHaveBeenCalled();
      expect(repoMock.insert).not.toHaveBeenCalled();
      expect(repoMock.findOne).not.toHaveBeenCalled();
    });

    it('maps a slug/domain unique violation to a Tenant ConflictError', async () => {
      repoMock.insert.mockRejectedValue(queryFailed('23505'));

      const error = await repository.save(tenant()).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({ code: 'Tenant.CONFLICT' });
      expect((error as Error).message).toContain('"acme"');
      expect((error as Error).message).toContain('"acme.com"');
      expect((error as { cause?: unknown }).cause).toBeInstanceOf(
        QueryFailedError,
      );
      expect(repoMock.findOne).not.toHaveBeenCalled();
    });

    it('mentions only the slug when the tenant has no email domain', async () => {
      repoMock.insert.mockRejectedValue(queryFailed('23505'));

      const error = await repository
        .save(tenant(null))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as Error).message).toContain('"acme"');
      expect((error as Error).message).not.toContain('domaine');
    });

    it('keeps the wrapped conflict detectable by the use case (isUniqueViolation contract)', async () => {
      repoMock.insert.mockRejectedValue(queryFailed('23505'));

      const error = await repository.save(tenant()).catch((e: unknown) => e);

      // The race handler in ResolveTenantUseCase relies on this exact contract:
      // a ConflictError whose cause carries the SQLSTATE must be recognized.
      expect(isUniqueViolation(error)).toBe(true);
    });

    it('rethrows a non-unique persistence error unchanged', async () => {
      repoMock.insert.mockRejectedValue(new Error('db down'));

      await expect(repository.save(tenant())).rejects.toThrow('db down');
    });

    it('rethrows a non-unique QueryFailedError unchanged (no wrap)', async () => {
      const fkError = queryFailed('23503');
      repoMock.insert.mockRejectedValue(fkError);

      // A foreign-key violation must not be mistaken for the tenant race and
      // must keep its original type so callers can still discriminate it.
      await expect(repository.save(tenant())).rejects.toBe(fkError);
    });

    it('fails closed with NotFoundError when the inserted row cannot be reloaded', async () => {
      repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'tenant-1' }] });
      repoMock.findOne.mockResolvedValue(null);

      await expect(repository.save(tenant())).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('reads', () => {
    it('findById queries by id', async () => {
      repoMock.findOne.mockResolvedValue(baseRow());

      const result = await repository.findById({ tenantId: 'tenant-1' });

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { id: 'tenant-1' },
      });
      expect(result?.id).toBe('tenant-1');
    });

    it('findBySlug queries by slug', async () => {
      repoMock.findOne.mockResolvedValue(baseRow());

      const result = await repository.findBySlug('acme');

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { slug: 'acme' },
      });
      expect(result?.slug).toBe('acme');
    });

    it('findByEmailDomain queries by normalized domain', async () => {
      repoMock.findOne.mockResolvedValue(baseRow());

      const result = await repository.findByEmailDomain('acme.com');

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { emailDomain: 'acme.com' },
      });
      expect(result?.emailDomain).toBe('acme.com');
    });

    it('returns null when no row matches', async () => {
      repoMock.findOne.mockResolvedValue(null);

      await expect(repository.findBySlug('missing')).resolves.toBeNull();
    });

    it('reads through the ambient transaction manager when one is active', async () => {
      const ambientRepo = { findOne: jest.fn().mockResolvedValue(baseRow()) };
      contextMock.getActiveManager.mockReturnValue({
        getRepository: jest.fn().mockReturnValue(ambientRepo),
      });

      const result = await repository.findById({ tenantId: 'tenant-1' });

      expect(ambientRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'tenant-1' },
      });
      expect(repoMock.findOne).not.toHaveBeenCalled();
      expect(result?.id).toBe('tenant-1');
    });

    // Isolation-critical: every tenant lookup (not just findById) must honour
    // the ambient transaction so a read inside a transaction never escapes to
    // the default connection. All three share `manager()`, this guards the
    // contract against a future refactor that bypasses it.
    it.each([
      {
        method: 'findBySlug' as const,
        arg: 'acme',
        where: { slug: 'acme' },
      },
      {
        method: 'findByEmailDomain' as const,
        arg: 'acme.com',
        where: { emailDomain: 'acme.com' },
      },
    ])('$method reads through the ambient transaction manager', async ({ method, arg, where }) => {
      const ambientRepo = { findOne: jest.fn().mockResolvedValue(baseRow()) };
      contextMock.getActiveManager.mockReturnValue({
        getRepository: jest.fn().mockReturnValue(ambientRepo),
      });

      const result = await repository[method](arg);

      expect(ambientRepo.findOne).toHaveBeenCalledWith({ where });
      expect(repoMock.findOne).not.toHaveBeenCalled();
      expect(result?.id).toBe('tenant-1');
    });
  });
});
