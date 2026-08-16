import type { ProjectRepository } from '../../application/ports/project.repository';
import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import { CreateProjectUseCase } from './create-project.use-case';

describe('CreateProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const useCase = new CreateProjectUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('crée un projet quand le slug est libre dans le tenant', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    const project = Project.create({
      id: '1',
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });
    (repo.create as jest.Mock).mockResolvedValue(project);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });

    expect(result).toBe(project);
    expect(repo.findBySlug).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      slug: 'website-redesign',
    });
    expect(repo.create).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });
  });

  it('lève un ConflictError si le slug existe déjà dans le tenant', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(
      Project.create({
        id: '1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        description: null,
      }),
    );

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        name: 'Other project',
        slug: 'website-redesign',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.create).not.toHaveBeenCalled();
  });
});
