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

export interface ListPendingProjectAttachmentsParams {
  tenantId: string;
  projectId: string;
  /** Only PENDING attachments created strictly before this instant. */
  createdBefore: Date;
}

export interface ProjectAttachmentRepository {
  findById(
    params: FindProjectAttachmentParams,
  ): Promise<ProjectAttachment | null>;
  listByProject(
    params: ListProjectAttachmentsParams,
  ): Promise<CursorPage<ProjectAttachment>>;
  /**
   * Lists PENDING attachments of a project created before the given instant.
   * Always tenant/project-scoped; used by the orphan cleanup job.
   */
  listPendingOlderThan(
    params: ListPendingProjectAttachmentsParams,
  ): Promise<ProjectAttachment[]>;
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
