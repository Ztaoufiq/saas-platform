import type { ProjectAttachmentRepository } from '../../application/ports/project-attachment.repository';
import type { ProjectRepository } from '../../application/ports/project.repository';
import { ProjectAttachment } from '../../domain/project-attachment.entity';
import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import { ListProjectAttachmentsUseCase } from './list-project-attachments.use-case';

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

describe('ListProjectAttachmentsUseCase', () => {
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

  const useCase = new ListProjectAttachmentsUseCase(
    projectRepository,
    attachmentRepository,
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
    (attachmentRepository.listByProject as jest.Mock).mockResolvedValue({
      items: [attachment],
      nextCursor: null,
    });
  });

  it('verifies project membership then lists tenant+project-scoped', async () => {
    const result = await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      limit: 20,
    });

    expect(projectRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'project-a',
    });
    expect(attachmentRepository.listByProject).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      limit: 20,
    });
    expect(result).toEqual({ items: [attachment], nextCursor: null });
  });

  it('clamps the limit between 1 and 100', async () => {
    await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      limit: 500,
    });
    expect(attachmentRepository.listByProject).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 100 }),
    );

    await useCase.execute({
      tenantId: 'tenant-a',
      projectId: 'project-a',
      limit: 0,
    });
    expect(attachmentRepository.listByProject).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 1 }),
    );
  });

  it('throws NotFoundError when the project is not in the tenant', async () => {
    (projectRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        projectId: 'project-x',
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(attachmentRepository.listByProject).not.toHaveBeenCalled();
  });
});
