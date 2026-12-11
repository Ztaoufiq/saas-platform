import type {
  ObjectStorage,
  PresignedUpload,
} from '../../application/ports/object-storage';
import type { ProjectAttachmentRepository } from '../../application/ports/project-attachment.repository';
import type { ProjectRepository } from '../../application/ports/project.repository';
import { ProjectAttachment } from '../../domain/project-attachment.entity';
import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import {
  CreateProjectAttachmentUseCase,
  type CreateProjectAttachmentInput,
} from './create-project-attachment.use-case';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const upload: PresignedUpload = {
  key: 'tenants/tenant-a/projects/project-a/attachment-1',
  url: 'https://s3.example.com/signed',
  method: 'PUT',
  headers: { 'Content-Type': 'application/pdf' },
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  fileName: 'report.pdf',
};

describe('CreateProjectAttachmentUseCase', () => {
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

  const useCase = new CreateProjectAttachmentUseCase(
    projectRepository,
    attachmentRepository,
    objectStorage,
  );

  const input: CreateProjectAttachmentInput = {
    tenantId: 'tenant-a',
    projectId: 'project-a',
    fileName: '../../report.pdf',
    contentType: 'application/pdf',
    contentLength: 1234,
    checksumSha256: CHECKSUM,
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
    (objectStorage.presignPut as jest.Mock).mockResolvedValue(upload);
    (attachmentRepository.save as jest.Mock).mockImplementation(
      async (attachment: ProjectAttachment) =>
        ProjectAttachment.create({
          id: attachment.id,
          tenantId: attachment.tenantId,
          projectId: attachment.projectId,
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          contentLength: attachment.contentLength,
          checksumSha256: attachment.checksumSha256,
          status: attachment.status,
          createdAt: attachment.createdAt,
          updatedAt: attachment.updatedAt,
          version: attachment.version + 1,
        }),
    );
  });

  it('checks the project, presigns the server-owned id, then saves', async () => {
    const result = await useCase.execute(input);

    expect(projectRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'project-a',
    });
    expect(objectStorage.presignPut).toHaveBeenCalledTimes(1);
    const presignArg = (objectStorage.presignPut as jest.Mock).mock.calls[0][0];
    expect(presignArg).toMatchObject({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: CHECKSUM,
    });
    expect(presignArg.attachmentId).toEqual(expect.any(String));

    const savedArg = (attachmentRepository.save as jest.Mock).mock
      .calls[0][0] as ProjectAttachment;
    expect(savedArg.id).toBe(presignArg.attachmentId);
    expect(savedArg.status).toBe('pending');

    // Presign must happen before persisting the PENDING row.
    expect(
      (objectStorage.presignPut as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(
      (attachmentRepository.save as jest.Mock).mock.invocationCallOrder[0]!,
    );

    expect(result.upload).toBe(upload);
    expect(result.attachment.version).toBe(1);
    expect(result.attachment.id).toBe(presignArg.attachmentId);
  });

  it('forwards expiresInSeconds to presignPut when provided', async () => {
    await useCase.execute({ ...input, expiresInSeconds: 120 });

    const presignArg = (objectStorage.presignPut as jest.Mock).mock.calls[0][0];
    expect(presignArg.expiresInSeconds).toBe(120);
  });

  it('omits expiresInSeconds from presignPut when not provided', async () => {
    await useCase.execute(input);

    const presignArg = (objectStorage.presignPut as jest.Mock).mock.calls[0][0];
    expect(presignArg).not.toHaveProperty('expiresInSeconds');
  });

  it('never forwards a client-supplied id or key', async () => {
    const clientInput = {
      ...input,
      attachmentId: 'client-id',
      key: 'tenants/tenant-a/projects/project-a/client-id',
    } as unknown as CreateProjectAttachmentInput;

    const result = await useCase.execute(clientInput);

    const presignArg = (objectStorage.presignPut as jest.Mock).mock.calls[0][0];
    expect(presignArg.attachmentId).not.toBe('client-id');
    expect(presignArg).not.toHaveProperty('key');
    expect(result.attachment.id).toBe(presignArg.attachmentId);
  });

  it('throws NotFoundError when the project is not in the tenant', async () => {
    (projectRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(NotFoundError);
    expect(objectStorage.presignPut).not.toHaveBeenCalled();
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('rejects an already-expired presigned upload without persisting', async () => {
    (objectStorage.presignPut as jest.Mock).mockResolvedValue({
      ...upload,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });

    await expect(useCase.execute(input)).rejects.toMatchObject({
      code: 'OBJECT_STORAGE.INVALID_REQUEST',
    });
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('rejects an expired presigned URL even when expiresAt is still in the future', async () => {
    (objectStorage.presignPut as jest.Mock).mockResolvedValue({
      ...upload,
      url: 'https://s3.example.com/signed?X-Amz-Date=20200101T000000Z&X-Amz-Expires=300',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    await expect(useCase.execute(input)).rejects.toMatchObject({
      code: 'OBJECT_STORAGE.INVALID_REQUEST',
    });
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });

  it('falls back to expiresAt for URLs without a supported expiry parameter', async () => {
    (objectStorage.presignPut as jest.Mock).mockResolvedValue({
      ...upload,
      url: 'https://s3.example.com/signed',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    await expect(useCase.execute(input)).resolves.toBeDefined();
    expect(attachmentRepository.save).toHaveBeenCalledTimes(1);
  });

  it('rejects an unparseable presigned expiry without persisting', async () => {
    (objectStorage.presignPut as jest.Mock).mockResolvedValue({
      ...upload,
      expiresAt: 'not-a-date',
    });

    await expect(useCase.execute(input)).rejects.toMatchObject({
      code: 'OBJECT_STORAGE.INVALID_REQUEST',
    });
    expect(attachmentRepository.save).not.toHaveBeenCalled();
  });
});
