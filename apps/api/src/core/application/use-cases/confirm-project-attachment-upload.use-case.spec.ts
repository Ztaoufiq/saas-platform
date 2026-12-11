import type { ObjectStorage } from '../../application/ports/object-storage';
import type { ProjectAttachmentRepository } from '../../application/ports/project-attachment.repository';
import type { ProjectRepository } from '../../application/ports/project.repository';
import {
  ProjectAttachment,
  ProjectAttachmentStatus,
} from '../../domain/project-attachment.entity';
import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import {
  ProjectAttachmentIntegrityError,
  ProjectAttachmentObjectMissingError,
} from '../../errors/project-attachment.errors';
import { ConfirmProjectAttachmentUploadUseCase } from './confirm-project-attachment-upload.use-case';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const attachment = (): ProjectAttachment =>
  ProjectAttachment.create({
    id: 'attachment-1',
    tenantId: 'tenant-a',
    projectId: 'project-a',
    fileName: 'report.pdf',
    contentType: 'application/pdf',
    contentLength: 1234,
    checksumSha256: CHECKSUM,
    version: 1,
  });

describe('ConfirmProjectAttachmentUploadUseCase', () => {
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

  const useCase = new ConfirmProjectAttachmentUploadUseCase(
    projectRepository,
    attachmentRepository,
    objectStorage,
  );

  const input = {
    tenantId: 'tenant-a',
    projectId: 'project-a',
    attachmentId: 'attachment-1',
  };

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
    (attachmentRepository.findById as jest.Mock).mockResolvedValue(
      attachment(),
    );
    (attachmentRepository.save as jest.Mock).mockImplementation(
      async (value: ProjectAttachment) => value,
    );
    (objectStorage.head as jest.Mock).mockResolvedValue({
      key: 'tenants/tenant-a/projects/project-a/attachment-1',
      bucket: 'bucket',
      contentType: 'application/pdf',
      contentLength: 1234,
      metadata: {},
    });
  });

  it('heads the scoped key then activates and saves the attachment', async () => {
    const result = await useCase.execute(input);

    expect(projectRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'project-a',
    });
    expect(attachmentRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      id: 'attachment-1',
    });
    expect(objectStorage.head).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      key: 'tenants/tenant-a/projects/project-a/attachment-1',
    });
    const saved = (attachmentRepository.save as jest.Mock).mock
      .calls[0][0] as ProjectAttachment;
    expect(saved.status).toBe(ProjectAttachmentStatus.ACTIVE);
    expect(result.status).toBe(ProjectAttachmentStatus.ACTIVE);
  });

  it('is idempotent and skips storage/write when already ACTIVE', async () => {
    const active = attachment();
    active.activate();
    (attachmentRepository.findById as jest.Mock).mockResolvedValue(active);

    const result = await useCase.execute(input);

    expect(result).toBe(active);
    expect(objectStorage.head).not.toHaveBeenCalled();
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('throws OBJECT_MISSING and does not activate when the object is absent', async () => {
    (objectStorage.head as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(
      ProjectAttachmentObjectMissingError,
    );
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('throws INTEGRITY on content length mismatch', async () => {
    (objectStorage.head as jest.Mock).mockResolvedValue({
      key: 'tenants/tenant-a/projects/project-a/attachment-1',
      bucket: 'bucket',
      contentType: 'application/pdf',
      contentLength: 999,
      metadata: {},
    });

    await expect(useCase.execute(input)).rejects.toMatchObject({
      code: 'PROJECT_ATTACHMENT.INTEGRITY',
    });
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('throws INTEGRITY on content type mismatch', async () => {
    (objectStorage.head as jest.Mock).mockResolvedValue({
      key: 'tenants/tenant-a/projects/project-a/attachment-1',
      bucket: 'bucket',
      contentType: 'text/html',
      contentLength: 1234,
      metadata: {},
    });

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(
      ProjectAttachmentIntegrityError,
    );
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when the project is not in the tenant', async () => {
    (projectRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(NotFoundError);
    expect(attachmentRepository.findById).not.toHaveBeenCalled();
    expect(objectStorage.head).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when the attachment is not in the project', async () => {
    (attachmentRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(NotFoundError);
    expect(objectStorage.head).not.toHaveBeenCalled();
  });
});
