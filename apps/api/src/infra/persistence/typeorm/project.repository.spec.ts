import { BadRequestException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { Project } from '../../../core/domain/project.entity';
import { ConflictError, NotFoundError } from '../../../core/errors/domain-error';
import { ProjectEntity } from './project.entity';
import { TypeOrmProjectRepository } from './project.repository';
import { TransactionContextStorage } from './transaction-context';

const baseRow = (overrides: Partial<ProjectEntity> = {}): ProjectEntity =>
  ({
    id: 'project-1',
    tenantId: 'tenant-a',
    name: 'Website redesign',
    slug: 'website-redesign',
    description: 'Marketing site revamp',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    version: 1,
    ...overrides,
  }) as ProjectEntity;

const queryFailed = (code: string): QueryFailedError => {
  const driverError = Object.assign(new Error('db error'), { code });
  return new QueryFailedError('query', [], driverError);
};

describe('TypeOrmProjectRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmProjectRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmProjectRepository(
      repoMock as unknown as Repository<ProjectEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  describe('save', () => {
    it('inserts when version is 0 and returns the persisted entity', async () => {
      repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'project-1' }] });
      repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
      });
      const result = await repository.save(project);

      expect(repoMock.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'project-1',
          tenantId: 'tenant-a',
          name: 'Website redesign',
          slug: 'website-redesign',
          version: 1,
        }),
      );
      expect(result).toBeInstanceOf(Project);
      expect(result.version).toBe(1);
    });

    it('updates with tenant-scoped, version-scoped criteria and increments version', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        version: 1,
      });
      project.rename('Website redesign v2');
      const result = await repository.save(project);

      expect(repoMock.update).toHaveBeenCalledWith(
        { id: 'project-1', tenantId: 'tenant-a', version: 1 },
        expect.objectContaining({
          name: 'Website redesign v2',
          version: 2,
          updatedAt: project.updatedAt,
        }),
      );
      expect(result.version).toBe(2);
    });

    it('reloads the saved row tenant-scoped', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        version: 1,
      });
      project.rename('Website redesign v2');
      await repository.save(project);

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { id: 'project-1', tenantId: 'tenant-a' },
      });
    });

    it('fails closed with PROJECT.CONFLICT without leaking identifiers on a lock mismatch', async () => {
      repoMock.update.mockResolvedValue({ affected: 0 });

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        version: 1,
      });
      project.rename('Website redesign v2');

      const error = await repository.save(project).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({
        code: 'PROJECT.CONFLICT',
        message: 'Conflit PROJECT : modification concurrente détectée',
      });
      expect((error as Error).message).not.toContain('project-1');
      expect((error as Error).message).not.toContain('tenant-a');
      expect(repoMock.findOne).not.toHaveBeenCalled();
    });

    it('maps a malformed uuid on the post-save reload to a BadRequestException', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockRejectedValue(queryFailed('22P02'));

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        version: 1,
      });
      project.rename('Website redesign v2');

      await expect(repository.save(project)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects with NotFoundError when the reloaded row is missing', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockResolvedValue(null);

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        version: 1,
      });
      project.rename('Website redesign v2');

      await expect(repository.save(project)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it('maps a unique violation on insert to a Project slug ConflictError', async () => {
      repoMock.insert.mockRejectedValue(queryFailed('23505'));

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
      });

      const error = await repository.save(project).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({
        code: 'Project.CONFLICT',
        message:
          'Conflit Project : slug "website-redesign" déjà utilisé dans ce tenant',
      });
    });

    it('maps a unique violation on update to a Project slug ConflictError', async () => {
      repoMock.update.mockRejectedValue(queryFailed('23505'));

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        version: 1,
      });
      project.changeSlug('website-redesign-v2');

      await expect(repository.save(project)).rejects.toMatchObject({
        code: 'Project.CONFLICT',
        message:
          'Conflit Project : slug "website-redesign-v2" déjà utilisé dans ce tenant',
      });
    });
  });

  describe('reads', () => {
    it('findById is tenant-scoped', async () => {
      repoMock.findOne.mockResolvedValue(baseRow());

      const result = await repository.findById({
        tenantId: 'tenant-a',
        id: 'project-1',
      });

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { id: 'project-1', tenantId: 'tenant-a' },
      });
      expect(result?.id).toBe('project-1');
    });

    it('returns null when findById does not match the tenant', async () => {
      repoMock.findOne.mockResolvedValue(null);

      const result = await repository.findById({
        tenantId: 'tenant-b',
        id: 'project-1',
      });

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { id: 'project-1', tenantId: 'tenant-b' },
      });
      expect(result).toBeNull();
    });

    it('findBySlug is tenant-scoped', async () => {
      repoMock.findOne.mockResolvedValue(baseRow());

      await repository.findBySlug({
        tenantId: 'tenant-a',
        slug: 'website-redesign',
      });

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: { slug: 'website-redesign', tenantId: 'tenant-a' },
      });
    });

    it('maps a malformed uuid on findById to a BadRequestException', async () => {
      repoMock.findOne.mockRejectedValue(queryFailed('22P02'));

      await expect(
        repository.findById({ tenantId: 'not-a-uuid', id: 'project-1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('maps a malformed uuid on findBySlug to a BadRequestException', async () => {
      repoMock.findOne.mockRejectedValue(queryFailed('22P02'));

      await expect(
        repository.findBySlug({ tenantId: 'not-a-uuid', slug: 'website-redesign' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('list is tenant-scoped', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([baseRow()]),
      };
      repoMock.createQueryBuilder.mockReturnValue(qb);

      const page = await repository.list({ tenantId: 'tenant-a', limit: 20 });

      expect(repoMock.createQueryBuilder).toHaveBeenCalledWith('project');
      expect(qb.where).toHaveBeenCalledWith('project.tenantId = :tenantId', {
        tenantId: 'tenant-a',
      });
      expect(page.items).toHaveLength(1);
      expect(page.items[0]?.tenantId).toBe('tenant-a');
      expect(page.nextCursor).toBeNull();
    });

    it('maps a malformed uuid on list to a BadRequestException', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockRejectedValue(queryFailed('22P02')),
      };
      repoMock.createQueryBuilder.mockReturnValue(qb);

      await expect(
        repository.list({ tenantId: 'not-a-uuid', limit: 20 }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('delete is tenant-scoped', async () => {
    await repository.delete({ tenantId: 'tenant-a', id: 'project-1' });

    expect(repoMock.delete).toHaveBeenCalledWith({
      id: 'project-1',
      tenantId: 'tenant-a',
    });
  });
});
