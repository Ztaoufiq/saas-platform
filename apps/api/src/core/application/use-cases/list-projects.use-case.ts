import { Project } from '../../domain/project.entity';
import type { ProjectRepository } from '../ports/project.repository';

export class ListProjectsUseCase {
  constructor(private readonly projectRepository: ProjectRepository) {}

  async execute(input: { tenantId: string }): Promise<Project[]> {
    return this.projectRepository.list(input);
  }
}
