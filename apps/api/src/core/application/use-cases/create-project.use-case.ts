import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import type { ProjectRepository } from '../ports/project.repository';

export class CreateProjectUseCase {
  constructor(private readonly projectRepository: ProjectRepository) {}

  async execute(input: {
    tenantId: string;
    name: string;
    slug: string;
    description?: string | null;
  }): Promise<Project> {
    const existing = await this.projectRepository.findBySlug({
      tenantId: input.tenantId,
      slug: input.slug,
    });
    if (existing) {
      throw new ConflictError(
        'Project',
        `slug "${input.slug}" déjà utilisé dans ce tenant`,
      );
    }

    return this.projectRepository.create({
      tenantId: input.tenantId,
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
    });
  }
}
