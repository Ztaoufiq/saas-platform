import { NotFoundError } from '../../errors/domain-error';
import type { ProjectRepository } from '../ports/project.repository';

export class DeleteProjectUseCase {
  constructor(private readonly projectRepository: ProjectRepository) {}

  async execute(input: { tenantId: string; id: string }): Promise<void> {
    const project = await this.projectRepository.findById(input);
    if (!project) {
      throw new NotFoundError('Project', input.id);
    }

    await this.projectRepository.delete(input);
  }
}
