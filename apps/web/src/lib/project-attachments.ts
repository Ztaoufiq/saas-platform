import { MAX_OBJECT_SIZE_BYTES } from '@saas/shared';
import { apiFetch } from './api';

export { MAX_OBJECT_SIZE_BYTES };

export type ProjectAttachmentStatus = 'pending' | 'active';

export interface ProjectAttachment {
  id: string;
  projectId: string;
  tenantId: string;
  fileName: string;
  contentType: string;
  contentLength: number;
  checksumSha256: string;
  status: ProjectAttachmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PresignedUpload {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
  fileName: string;
}

export interface CreateProjectAttachmentInput {
  fileName: string;
  contentType: string;
  contentLength: number;
  checksumSha256: string;
}

export interface CreateProjectAttachmentResult {
  attachment: ProjectAttachment;
  upload: PresignedUpload;
}

export interface ListProjectAttachmentsParams {
  limit?: number;
  cursor?: string | null;
}

export interface ProjectAttachmentPage {
  items: ProjectAttachment[];
  nextCursor: string | null;
}

export async function createProjectAttachment(
  projectId: string,
  input: CreateProjectAttachmentInput,
): Promise<CreateProjectAttachmentResult> {
  return apiFetch<CreateProjectAttachmentResult>(
    `/projects/${projectId}/attachments`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export async function listProjectAttachments(
  projectId: string,
  params: ListProjectAttachmentsParams = {},
): Promise<ProjectAttachmentPage> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.cursor) {
    search.set('cursor', params.cursor);
  }
  const query = search.toString();
  return apiFetch<ProjectAttachmentPage>(
    `/projects/${projectId}/attachments${query ? `?${query}` : ''}`,
  );
}

export async function confirmProjectAttachment(
  projectId: string,
  attachmentId: string,
): Promise<ProjectAttachment> {
  return apiFetch<ProjectAttachment>(
    `/projects/${projectId}/attachments/${attachmentId}/confirm`,
    { method: 'POST' },
  );
}

export async function deleteProjectAttachment(
  projectId: string,
  attachmentId: string,
): Promise<void> {
  await apiFetch<unknown>(
    `/projects/${projectId}/attachments/${attachmentId}`,
    { method: 'DELETE' },
  );
}
