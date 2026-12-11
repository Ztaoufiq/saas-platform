import type { ObjectStorage } from '../../application/ports/object-storage';
import type { ProjectAttachmentRepository } from '../../application/ports/project-attachment.repository';
import type { ProjectRepository } from '../../application/ports/project.repository';
import { ProjectAttachment } from '../../domain/project-attachment.entity';
import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import { DeleteProjectAttachmentUseCase } from './delete-project-attachment.use-case';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const attachment = ProjectAttachment.create({
  id: 'attachment-1',
  tenantId: 'tenant-a',
  projectId: 'project-a',
  fileName: 'report.pdf',
  contentType: 'application/pdf',
  contentLength: 1,
  checksumSha256: CHECKSUM,
});

describe('DeleteProjectAttachmentUseCase', () => {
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

  const useCase = new DeleteProjectAttachmentUseCase(
    projectRepository,
    attachmentRepository,
    objectStorage,
  );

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
    (attachmentRepository.findById as jest.Mock).mockResolvedValue(attachment);
  });

  it('deletes the S3 object first, then the tenant/project-scoped row', async () => {
    await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      id: 'attachment-1',
    });

    expect(attachmentRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      id: 'attachment-1',
    });
    expect(objectStorage.delete).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      key: 'tenants/tenant-a/projects/project-a/attachment-1',
    });
    expect(attachmentRepository.delete).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      id: 'attachment-1',
    });

    expect(
      (objectStorage.delete as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(
      (attachmentRepository.delete as jest.Mock).mock.invocationCallOrder[0]!,
    );
  });

  it('does not delete the row when deleting the S3 object fails', async () => {
    (objectStorage.delete as jest.Mock).mockRejectedValue(new Error('s3 down'));

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        id: 'attachment-1',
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
        id: 'attachment-1',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(attachmentRepository.findById).not.toHaveBeenCalled();
    expect(objectStorage.delete).not.toHaveBeenCalled();
    expect(attachmentRepository.delete).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when the attachment is not in the project', async () => {
    (attachmentRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        projectId: 'project-a',
        id: 'missing',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(objectStorage.delete).not.toHaveBeenCalled();
    expect(attachmentRepository.delete).not.toHaveBeenCalled();
  });
});
