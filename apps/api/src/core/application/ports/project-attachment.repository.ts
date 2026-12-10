import type { ProjectAttachment } from '../../domain/project-attachment.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindProjectAttachmentParams {
  tenantId: string;
  projectId: string;
  id: string;
}

export interface ListProjectAttachmentsParams extends CursorParams {
  projectId: string;
}

export interface DeleteProjectAttachmentParams {
  tenantId: string;
  projectId: string;
  id: string;
}

export interface ProjectAttachmentRepository {
  findById(
    params: FindProjectAttachmentParams,
  ): Promise<ProjectAttachment | null>;
  listByProject(
    params: ListProjectAttachmentsParams,
  ): Promise<CursorPage<ProjectAttachment>>;
  /**
   * Persists the aggregate tenant/project-scoped with optimistic versioning.
   * Insert when `version === 0`, otherwise an update guarded by
   * `(id, tenantId, projectId, version)`. A zero-row update is reported as a
   * `PROJECT_ATTACHMENT.CONFLICT` (fail closed, no existence leak).
   */
  save(attachment: ProjectAttachment): Promise<ProjectAttachment>;
  delete(params: DeleteProjectAttachmentParams): Promise<void>;
}

export const PROJECT_ATTACHMENT_REPOSITORY = Symbol(
  'PROJECT_ATTACHMENT_REPOSITORY',
);
