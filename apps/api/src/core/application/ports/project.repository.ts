import { Project } from '../../domain/project.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindProjectParams {
  tenantId: string;
  id: string;
}

export interface FindProjectBySlugParams {
  tenantId: string;
  slug: string;
}

export interface DeleteProjectParams {
  tenantId: string;
  id: string;
}

export interface ProjectRepository {
  findById(params: FindProjectParams): Promise<Project | null>;
  findBySlug(params: FindProjectBySlugParams): Promise<Project | null>;
  list(params: CursorParams): Promise<CursorPage<Project>>;
  /**
   * Persists the aggregate tenant-scoped with optimistic versioning. Insert
   * when `version === 0`, otherwise an update guarded by `(id, tenantId,
   * version)`.
   */
  save(project: Project): Promise<Project>;
  delete(params: DeleteProjectParams): Promise<void>;
}

export const PROJECT_REPOSITORY = Symbol('PROJECT_REPOSITORY');
