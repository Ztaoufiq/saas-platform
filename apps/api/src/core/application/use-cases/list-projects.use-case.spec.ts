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

  const project = Project.create({
    id: '1',
    tenantId: 'tenant-a',
    name: 'Website redesign',
    slug: 'website-redesign',
    description: null,
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retourne la page de projets du tenant', async () => {
    (repo.list as jest.Mock).mockResolvedValue({
      items: [project],
      nextCursor: null,
    });

    const result = await useCase.execute({ tenantId: 'tenant-a', limit: 20 });

    expect(result).toEqual({ items: [project], nextCursor: null });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 20 });
  });

  it('borne la limite entre 1 et 100 (défense en profondeur)', async () => {
    (repo.list as jest.Mock).mockResolvedValue({ items: [], nextCursor: null });

    await useCase.execute({ tenantId: 'tenant-a', limit: 500 });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 100 });

    await useCase.execute({ tenantId: 'tenant-a', limit: 0 });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 1 });
  });

  it('retourne une page vide quand le tenant n’a aucun projet', async () => {
    (repo.list as jest.Mock).mockResolvedValue({ items: [], nextCursor: null });

    await expect(
      useCase.execute({ tenantId: 'tenant-a', limit: 20 }),
    ).resolves.toEqual({ items: [], nextCursor: null });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 20 });
  });
});
