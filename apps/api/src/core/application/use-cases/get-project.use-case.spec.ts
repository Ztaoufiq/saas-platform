import type { ProjectRepository } from '../../application/ports/project.repository';
import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import { GetProjectUseCase } from './get-project.use-case';

describe('GetProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const useCase = new GetProjectUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retourne le projet trouvé dans le tenant', async () => {
    const project = Project.create({
      id: '1',
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: null,
    });
    (repo.findById as jest.Mock).mockResolvedValue(project);

    const result = await useCase.execute({ tenantId: 'tenant-a', id: '1' });

    expect(result).toBe(project);
    expect(repo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: '1',
    });
  });

  it('lève NotFoundError si le projet est introuvable dans le tenant', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({ tenantId: 'tenant-a', id: 'inconnu' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
