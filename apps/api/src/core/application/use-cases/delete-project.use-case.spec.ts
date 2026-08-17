import type { ProjectRepository } from '../../application/ports/project.repository';
import type { AuditGateway } from '../../application/ports/audit-gateway';
import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import { DeleteProjectUseCase } from './delete-project.use-case';

describe('DeleteProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new DeleteProjectUseCase(repo, auditGateway);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('supprime le projet existant du tenant', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(
      Project.create({
        id: '1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        description: null,
      }),
    );

    await useCase.execute({ tenantId: 'tenant-a', actorId: 'user-a', id: '1' });

    expect(repo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: '1',
    });
    expect(repo.delete).toHaveBeenCalledWith({ tenantId: 'tenant-a', id: '1' });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'DELETE',
      resource: 'project',
      payload: { projectId: '1' },
    });
  });

  it('lève NotFoundError si le projet est introuvable dans le tenant', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        id: 'inconnu',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.delete).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });
});
