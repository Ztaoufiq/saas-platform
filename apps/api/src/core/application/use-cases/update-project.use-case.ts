import { Project } from '../../domain/project.entity';
import { ConflictError, NotFoundError } from '../../errors/domain-error';
import type { ProjectRepository } from '../ports/project.repository';

export class UpdateProjectUseCase {
  constructor(private readonly projectRepository: ProjectRepository) {}

  async execute(input: {
    tenantId: string;
    id: string;
    name?: string;
    slug?: string;
    description?: string | null;
  }): Promise<Project> {
    const existing = await this.projectRepository.findById({
      tenantId: input.tenantId,
      id: input.id,
    });
    if (!existing) {
      throw new NotFoundError('Project', input.id);
    }

    const name = input.name ?? existing.name;
    const slug = input.slug ?? existing.slug;
    const description =
      input.description !== undefined ? input.description : existing.description;

    if (slug !== existing.slug) {
      const existingBySlug = await this.projectRepository.findBySlug({
        tenantId: input.tenantId,
        slug,
      });
      if (existingBySlug && existingBySlug.id !== existing.id) {
        throw new ConflictError(
          'Project',
          `slug "${slug}" déjà utilisé dans ce tenant`,
        );
      }
    }

    return this.projectRepository.update({
      tenantId: input.tenantId,
      id: input.id,
      name,
      slug,
      description,
    });
  }
}
