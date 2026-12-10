import { randomUUID } from 'node:crypto';
import { DomainError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { buildObjectKey, sanitizeObjectFileName } from './object-storage-key';
import type { TenantId } from './tenant.entity';

export type ProjectAttachmentId = string;

export enum ProjectAttachmentStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
}

const MAX_CONTENT_TYPE_LENGTH = 255;

const invalid = (detail: string): DomainError =>
  new DomainError(
    `Pièce jointe de projet invalide : ${detail}`,
    'PROJECT_ATTACHMENT.INVALID',
  );

export class ProjectAttachment extends AggregateRoot {
  private constructor(
    public readonly id: ProjectAttachmentId,
    public readonly tenantId: TenantId,
    public readonly projectId: string,
    public fileName: string,
    public contentType: string,
    public contentLength: number,
    public checksumSha256: string,
    public status: ProjectAttachmentStatus,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id?: ProjectAttachmentId;
    tenantId: TenantId;
    projectId: string;
    fileName: string;
    contentType: string;
    contentLength: number;
    checksumSha256: string;
    status?: ProjectAttachmentStatus;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): ProjectAttachment {
    const id = props.id ?? randomUUID();
    if (!id.trim()) {
      throw invalid('id is required');
    }
    if (!props.tenantId?.trim()) {
      throw invalid('tenantId is required');
    }
    if (!props.projectId?.trim()) {
      throw invalid('projectId is required');
    }
    const checksumSha256 = props.checksumSha256?.trim() ?? '';
    if (!checksumSha256) {
      throw invalid('checksumSha256 is required');
    }
    const contentType = props.contentType?.trim() ?? '';
    if (!contentType) {
      throw invalid('contentType is required');
    }
    if (contentType.length > MAX_CONTENT_TYPE_LENGTH) {
      throw invalid(
        `contentType must be at most ${MAX_CONTENT_TYPE_LENGTH} characters`,
      );
    }
    if (!Number.isInteger(props.contentLength) || props.contentLength < 0) {
      throw invalid('contentLength must be a non-negative integer');
    }

    const createdAt = props.createdAt ?? new Date();
    return new ProjectAttachment(
      id,
      props.tenantId,
      props.projectId,
      sanitizeObjectFileName(props.fileName),
      contentType,
      props.contentLength,
      checksumSha256,
      props.status ?? ProjectAttachmentStatus.PENDING,
      createdAt,
      props.updatedAt ?? createdAt,
      props.version ?? 0,
    );
  }

  /**
   * The storage key is always built server-side from the trusted scope and the
   * server-owned attachment id; it is never accepted from the client.
   */
  get objectKey(): string {
    return buildObjectKey({
      tenantId: this.tenantId,
      projectId: this.projectId,
      attachmentId: this.id,
    });
  }

  /**
   * Idempotent PENDING -> ACTIVE transition. Emits no domain event: AWS-4a adds
   * no outbox entry for attachments.
   */
  activate(now: Date = new Date()): void {
    if (this.status === ProjectAttachmentStatus.ACTIVE) {
      return;
    }
    this.status = ProjectAttachmentStatus.ACTIVE;
    this.updatedAt = now;
  }
}
