import type { ProjectRepository } from '../../application/ports/project.repository';
import type { AuditGateway } from '../../application/ports/audit-gateway';
import { Project } from '../../domain/project.entity';
import { ConflictError, NotFoundError } from '../../errors/domain-error';
import { UpdateProjectUseCase } from './update-project.use-case';

describe('UpdateProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new UpdateProjectUseCase(repo, auditGateway);

  const existing = Project.create({
    id: '1',
    tenantId: 'tenant-a',
    name: 'Website redesign',
    slug: 'website-redesign',
    description: 'Marketing site revamp',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (repo.findById as jest.Mock).mockResolvedValue(existing);
  });

  it('met à jour les champs fournis et délègue au repository', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    const updated = Project.create({
      id: existing.id,
      tenantId: existing.tenantId,
      name: 'Website redesign v2',
      slug: 'website-redesign-v2',
      description: 'New description',
      createdAt: existing.createdAt,
    });
    (repo.update as jest.Mock).mockResolvedValue(updated);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      id: '1',
      name: 'Website redesign v2',
      slug: 'website-redesign-v2',
      description: 'New description',
    });

    expect(result).toBe(updated);
    expect(repo.findBySlug).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      slug: 'website-redesign-v2',
    });
    expect(repo.update).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: '1',
      name: 'Website redesign v2',
      slug: 'website-redesign-v2',
      description: 'New description',
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'UPDATE',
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
    expect(repo.update).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('lève ConflictError si le nouveau slug appartient à un autre projet', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(
      Project.create({
        id: '2',
        tenantId: 'tenant-a',
        name: 'Other project',
        slug: 'website-redesign-v2',
        description: null,
      }),
    );

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        id: '1',
        slug: 'website-redesign-v2',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.update).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('laisse inchangé le slug du projet lui-même (pas de conflit)', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(existing);
    (repo.update as jest.Mock).mockResolvedValue(existing);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        id: '1',
        name: 'Renamed',
      }),
    ).resolves.toBe(existing);
    expect(repo.findBySlug).not.toHaveBeenCalled();
  });

  it('transmet description: null pour effacer explicitement la description', async () => {
    (repo.update as jest.Mock).mockResolvedValue(existing);

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      id: '1',
      description: null,
    });

    expect(repo.update).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: '1',
      name: existing.name,
      slug: existing.slug,
      description: null,
    });
    expect(repo.findBySlug).not.toHaveBeenCalled();
  });
});
