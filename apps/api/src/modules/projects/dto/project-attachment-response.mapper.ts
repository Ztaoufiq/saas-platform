import type {
  ProjectAttachment,
  ProjectAttachmentStatus,
} from '../../../core/domain/project-attachment.entity';
import type { PresignedUpload } from '../../../core/application/ports/object-storage';

export interface ProjectAttachmentResponseDto {
  id: string;
  projectId: string;
  tenantId: string;
  fileName: string;
  contentType: string;
  contentLength: number;
  checksumSha256: string;
  status: ProjectAttachmentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PresignedUploadResponseDto {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
  fileName: string;
}

export interface ProjectAttachmentCreatedResponseDto {
  attachment: ProjectAttachmentResponseDto;
  upload: PresignedUploadResponseDto;
}

export function toProjectAttachmentResponseDto(
  attachment: ProjectAttachment,
): ProjectAttachmentResponseDto {
  return {
    id: attachment.id,
    projectId: attachment.projectId,
    tenantId: attachment.tenantId,
    fileName: attachment.fileName,
    contentType: attachment.contentType,
    contentLength: attachment.contentLength,
    checksumSha256: attachment.checksumSha256,
    status: attachment.status,
    createdAt: attachment.createdAt,
    updatedAt: attachment.updatedAt,
  };
}

/**
 * Projects the presigned upload for the client. The internal storage key is
 * deliberately omitted: only the signed URL, method, required headers and
 * expiry are exposed.
 */
export function toPresignedUploadResponseDto(
  upload: PresignedUpload,
): PresignedUploadResponseDto {
  return {
    url: upload.url,
    method: upload.method,
    headers: upload.headers,
    expiresAt: upload.expiresAt,
    fileName: upload.fileName,
  };
}
