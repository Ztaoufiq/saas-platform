import { Project } from '../../domain/project.entity';
import type { ProjectRepository } from '../ports/project.repository';
import { MAX_LIMIT, type CursorPage, type CursorParams } from '../ports/pagination';

export class ListProjectsUseCase {
  constructor(private readonly projectRepository: ProjectRepository) {}

  async execute(params: CursorParams): Promise<CursorPage<Project>> {
    const limit = Math.min(Math.max(params.limit, 1), MAX_LIMIT);
    return this.projectRepository.list({ ...params, limit });
  }
}
