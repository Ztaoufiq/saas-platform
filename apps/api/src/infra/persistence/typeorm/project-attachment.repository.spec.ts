import { BadRequestException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import {
  ProjectAttachment,
  ProjectAttachmentStatus,
} from '../../../core/domain/project-attachment.entity';
import {
  ConflictError,
  NotFoundError,
} from '../../../core/errors/domain-error';
import {
  ProjectAttachmentEntity,
  ProjectAttachmentStatusColumn,
} from './project-attachment.entity';
import { TypeOrmProjectAttachmentRepository } from './project-attachment.repository';
import { TransactionContextStorage } from './transaction-context';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const baseRow = (
  overrides: Partial<ProjectAttachmentEntity> = {},
): ProjectAttachmentEntity =>
  ({
    id: 'attachment-1',
    tenantId: 'tenant-a',
    projectId: 'project-a',
    fileName: 'report.pdf',
    contentType: 'application/pdf',
    contentLength: 1234,
    checksumSha256: CHECKSUM,
    status: ProjectAttachmentStatusColumn.PENDING,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    version: 1,
    ...overrides,
  }) as ProjectAttachmentEntity;

const queryFailed = (code: string): QueryFailedError => {
  const driverError = Object.assign(new Error('db error'), { code });
  return new QueryFailedError('query', [], driverError);
};

const createAttachment = (version = 0): ProjectAttachment =>
  ProjectAttachment.create({
    id: 'attachment-1',
    tenantId: 'tenant-a',
    projectId: 'project-a',
    fileName: 'report.pdf',
    contentType: 'application/pdf',
    contentLength: 1234,
    checksumSha256: CHECKSUM,
    version,
  });

describe('TypeOrmProjectAttachmentRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    find: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmProjectAttachmentRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      find: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmProjectAttachmentRepository(
      repoMock as unknown as Repository<ProjectAttachmentEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  describe('save', () => {
    it('inserts when version is 0 and returns the persisted entity', async () => {
      repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'attachment-1' }] });
      repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));

      const result = await repository.save(createAttachment(0));

      expect(repoMock.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'attachment-1',
          tenantId: 'tenant-a',
          projectId: 'project-a',
          fileName: 'report.pdf',
          status: 'pending',
          version: 1,
        }),
      );
      expect(result).toBeInstanceOf(ProjectAttachment);
      expect(result.version).toBe(1);
    });

    it('updates with tenant/project/version-scoped criteria and increments version', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockResolvedValue(
        baseRow({
          status: ProjectAttachmentStatusColumn.ACTIVE,
          version: 2,
        }),
      );

      const attachment = createAttachment(1);
      attachment.activate(new Date('2026-03-01T00:00:00.000Z'));

      const result = await repository.save(attachment);

      expect(repoMock.update).toHaveBeenCalledWith(
        {
          id: 'attachment-1',
          tenantId: 'tenant-a',
          projectId: 'project-a',
          version: 1,
        },
        expect.objectContaining({
          status: 'active',
          version: 2,
          updatedAt: attachment.updatedAt,
        }),
      );
      expect(result.status).toBe(ProjectAttachmentStatus.ACTIVE);
      expect(result.version).toBe(2);
    });

    it('reloads the saved row tenant+project-scoped', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

      const attachment = createAttachment(1);
      attachment.activate();
      await repository.save(attachment);

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: {
          id: 'attachment-1',
          tenantId: 'tenant-a',
          projectId: 'project-a',
        },
      });
    });

    it('fails closed with PROJECT_ATTACHMENT.CONFLICT without leaking identifiers', async () => {
      repoMock.update.mockResolvedValue({ affected: 0 });

      const attachment = createAttachment(1);
      attachment.activate();

      const error = await repository.save(attachment).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({ code: 'PROJECT_ATTACHMENT.CONFLICT' });
      expect((error as Error).message).not.toContain('attachment-1');
      expect((error as Error).message).not.toContain('tenant-a');
      expect((error as Error).message).not.toContain('project-a');
      expect(repoMock.findOne).not.toHaveBeenCalled();
    });

    it('maps a 23505 unique violation on insert to PROJECT_ATTACHMENT.CONFLICT', async () => {
      repoMock.insert.mockRejectedValue(queryFailed('23505'));

      const error = await repository
        .save(createAttachment(0))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({ code: 'PROJECT_ATTACHMENT.CONFLICT' });
      expect((error as Error).message).not.toContain('attachment-1');
      expect((error as Error).message).not.toContain('tenant-a');
      expect(repoMock.findOne).not.toHaveBeenCalled();
    });

    it('maps a malformed uuid on the post-save reload to a BadRequestException', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockRejectedValue(queryFailed('22P02'));

      const attachment = createAttachment(1);
      attachment.activate();

      await expect(repository.save(attachment)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects with NotFoundError when the reloaded row is missing', async () => {
      repoMock.update.mockResolvedValue({ affected: 1 });
      repoMock.findOne.mockResolvedValue(null);

      const attachment = createAttachment(1);
      attachment.activate();

      await expect(repository.save(attachment)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('reads', () => {
    it('findById is tenant+project-scoped', async () => {
      repoMock.findOne.mockResolvedValue(baseRow());

      const result = await repository.findById({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        id: 'attachment-1',
      });

      expect(repoMock.findOne).toHaveBeenCalledWith({
        where: {
          id: 'attachment-1',
          tenantId: 'tenant-a',
          projectId: 'project-a',
        },
      });
      expect(result?.id).toBe('attachment-1');
    });

    it('returns null when findById does not match tenant or project', async () => {
      repoMock.findOne.mockResolvedValue(null);

      const result = await repository.findById({
        tenantId: 'tenant-b',
        projectId: 'project-b',
        id: 'attachment-1',
      });

      expect(result).toBeNull();
    });

    it('maps a malformed uuid on findById to a BadRequestException', async () => {
      repoMock.findOne.mockRejectedValue(queryFailed('22P02'));

      await expect(
        repository.findById({
          tenantId: 'not-a-uuid',
          projectId: 'project-a',
          id: 'attachment-1',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('listByProject filters by tenant and project', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([baseRow()]),
      };
      repoMock.createQueryBuilder.mockReturnValue(qb);

      const page = await repository.listByProject({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        limit: 20,
      });

      expect(repoMock.createQueryBuilder).toHaveBeenCalledWith('attachment');
      expect(qb.where).toHaveBeenCalledWith('attachment.tenantId = :tenantId', {
        tenantId: 'tenant-a',
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'attachment.projectId = :projectId',
        { projectId: 'project-a' },
      );
      expect(page.items).toHaveLength(1);
      expect(page.items[0]?.projectId).toBe('project-a');
      expect(page.nextCursor).toBeNull();
    });

    it('maps a malformed uuid on listByProject to a BadRequestException', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockRejectedValue(queryFailed('22P02')),
      };
      repoMock.createQueryBuilder.mockReturnValue(qb);

      await expect(
        repository.listByProject({
          tenantId: 'not-a-uuid',
          projectId: 'project-a',
          limit: 20,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('listPendingOlderThan filters tenant+project+PENDING+createdAt', async () => {
      const createdBefore = new Date('2026-06-01T11:30:00.000Z');
      repoMock.find.mockResolvedValue([
        baseRow({ id: 'attachment-1' }),
        baseRow({ id: 'attachment-2' }),
      ]);

      const result = await repository.listPendingOlderThan({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        createdBefore,
      });

      expect(repoMock.find).toHaveBeenCalledWith({
        where: {
          tenantId: 'tenant-a',
          projectId: 'project-a',
          status: ProjectAttachmentStatusColumn.PENDING,
          createdAt: expect.any(Object),
        },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      expect(result.map((item) => item.id)).toEqual([
        'attachment-1',
        'attachment-2',
      ]);
    });

    it('maps a malformed uuid on listPendingOlderThan to a BadRequestException', async () => {
      repoMock.find.mockRejectedValue(queryFailed('22P02'));

      await expect(
        repository.listPendingOlderThan({
          tenantId: 'not-a-uuid',
          projectId: 'project-a',
          createdBefore: new Date(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('delete is tenant+project-scoped', async () => {
    await repository.delete({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      id: 'attachment-1',
    });

    expect(repoMock.delete).toHaveBeenCalledWith({
      id: 'attachment-1',
      tenantId: 'tenant-a',
      projectId: 'project-a',
    });
  });
});
