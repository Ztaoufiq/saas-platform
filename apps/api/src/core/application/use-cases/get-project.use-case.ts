import { Project } from '../../domain/project.entity';
import { NotFoundError } from '../../errors/domain-error';
import type { ProjectRepository } from '../ports/project.repository';

export class GetProjectUseCase {
  constructor(private readonly projectRepository: ProjectRepository) {}

  async execute(input: { tenantId: string; id: string }): Promise<Project> {
    const project = await this.projectRepository.findById(input);
    if (!project) {
      throw new NotFoundError('Project', input.id);
    }
    return project;
  }
}
