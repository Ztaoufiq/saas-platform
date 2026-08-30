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

export interface CreateProjectParams {
  tenantId: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface UpdateProjectParams {
  tenantId: string;
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface DeleteProjectParams {
  tenantId: string;
  id: string;
}

export interface ProjectRepository {
  findById(params: FindProjectParams): Promise<Project | null>;
  findBySlug(params: FindProjectBySlugParams): Promise<Project | null>;
  list(params: CursorParams): Promise<CursorPage<Project>>;
  create(params: CreateProjectParams): Promise<Project>;
  update(params: UpdateProjectParams): Promise<Project>;
  delete(params: DeleteProjectParams): Promise<void>;
}

export const PROJECT_REPOSITORY = Symbol('PROJECT_REPOSITORY');
