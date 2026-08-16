import type { ProjectRepository } from '../../application/ports/project.repository';
import { Project } from '../../domain/project.entity';
import { ListProjectsUseCase } from './list-projects.use-case';

describe('ListProjectsUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const useCase = new ListProjectsUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retourne les projets du tenant', async () => {
    const project = Project.create({
      id: '1',
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: null,
    });
    (repo.list as jest.Mock).mockResolvedValue([project]);

    const result = await useCase.execute({ tenantId: 'tenant-a' });

    expect(result).toEqual([project]);
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a' });
  });

  it('retourne une liste vide quand le tenant n’a aucun projet', async () => {
    (repo.list as jest.Mock).mockResolvedValue([]);

    await expect(useCase.execute({ tenantId: 'tenant-a' })).resolves.toEqual([]);
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a' });
  });
});
