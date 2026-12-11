import type { ObjectStorage } from '../../application/ports/object-storage';
import type { ProjectAttachmentRepository } from '../../application/ports/project-attachment.repository';
import type { ProjectRepository } from '../../application/ports/project.repository';
import { ProjectAttachment } from '../../domain/project-attachment.entity';
import { Project } from '../../domain/project.entity';
import { DomainError, NotFoundError } from '../../errors/domain-error';
import { CleanupExpiredProjectAttachmentsUseCase } from './cleanup-expired-project-attachments.use-case';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const attachment = (id: string): ProjectAttachment =>
  ProjectAttachment.create({
    id,
    tenantId: 'tenant-a',
    projectId: 'project-a',
    fileName: `${id}.pdf`,
    contentType: 'application/pdf',
    contentLength: 10,
    checksumSha256: CHECKSUM,
    version: 1,
  });

describe('CleanupExpiredProjectAttachmentsUseCase', () => {
  const projectRepository: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const attachmentRepository: ProjectAttachmentRepository = {
    findById: jest.fn(),
    listByProject: jest.fn(),
    listPendingOlderThan: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const objectStorage: ObjectStorage = {
    put: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
    head: jest.fn(),
    presignPut: jest.fn(),
    presignGet: jest.fn(),
  };

  const useCase = new CleanupExpiredProjectAttachmentsUseCase(
    projectRepository,
    attachmentRepository,
    objectStorage,
  );

  const now = new Date('2026-06-01T12:00:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
    (projectRepository.findById as jest.Mock).mockResolvedValue(
      Project.create({
        id: 'project-a',
        tenantId: 'tenant-a',
        name: 'Website',
        slug: 'website',
      }),
    );
  });

  it('deletes each orphan object then its row and returns the count', async () => {
    (attachmentRepository.listPendingOlderThan as jest.Mock).mockResolvedValue([
      attachment('attachment-1'),
      attachment('attachment-2'),
    ]);

    const count = await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      now,
      maxAgeMinutes: 30,
    });

    expect(count).toBe(2);
    expect(attachmentRepository.listPendingOlderThan).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      createdBefore: new Date('2026-06-01T11:30:00.000Z'),
    });
    expect(objectStorage.delete).toHaveBeenCalledTimes(2);
    expect(attachmentRepository.delete).toHaveBeenCalledTimes(2);
    expect(
      (objectStorage.delete as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(
      (attachmentRepository.delete as jest.Mock).mock.invocationCallOrder[0]!,
    );
  });

  it('defaults the max age to 30 minutes', async () => {
    (attachmentRepository.listPendingOlderThan as jest.Mock).mockResolvedValue(
      [],
    );

    await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      now,
    });

    expect(attachmentRepository.listPendingOlderThan).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      createdBefore: new Date('2026-06-01T11:30:00.000Z'),
    });
  });

  it('returns 0 when there is no orphan', async () => {
    (attachmentRepository.listPendingOlderThan as jest.Mock).mockResolvedValue(
      [],
    );

    const count = await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      now,
    });

    expect(count).toBe(0);
    expect(objectStorage.delete).not.toHaveBeenCalled();
    expect(attachmentRepository.delete).not.toHaveBeenCalled();
  });

  it('stops before the DB delete when the S3 delete fails', async () => {
    (attachmentRepository.listPendingOlderThan as jest.Mock).mockResolvedValue([
      attachment('attachment-1'),
    ]);
    (objectStorage.delete as jest.Mock).mockRejectedValue(new Error('s3 down'));

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        now,
      }),
    ).rejects.toThrow('s3 down');

    expect(attachmentRepository.delete).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when the project is not in the tenant', async () => {
    (projectRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        projectId: 'project-x',
        now,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(attachmentRepository.listPendingOlderThan).not.toHaveBeenCalled();
  });

  it('rejects a negative max age', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        now,
        maxAgeMinutes: -1,
      }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(attachmentRepository.listPendingOlderThan).not.toHaveBeenCalled();
  });
});
