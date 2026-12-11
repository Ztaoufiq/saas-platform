import {
  ProjectAttachment,
  ProjectAttachmentStatus,
} from '../../domain/project-attachment.entity';
import { NotFoundError } from '../../errors/domain-error';
import {
  ProjectAttachmentIntegrityError,
  ProjectAttachmentObjectMissingError,
} from '../../errors/project-attachment.errors';
import type {
  ObjectStorage,
  ObjectStorageHead,
} from '../ports/object-storage';
import type { ProjectAttachmentRepository } from '../ports/project-attachment.repository';
import type { ProjectRepository } from '../ports/project.repository';

export interface ConfirmProjectAttachmentUploadInput {
  tenantId: string;
  projectId: string;
  attachmentId: string;
}

export class ConfirmProjectAttachmentUploadUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly attachmentRepository: ProjectAttachmentRepository,
    private readonly objectStorage: ObjectStorage,
  ) {}

  async execute(
    input: ConfirmProjectAttachmentUploadInput,
  ): Promise<ProjectAttachment> {
    const project = await this.projectRepository.findById({
      tenantId: input.tenantId,
      id: input.projectId,
    });
    if (!project) {
      throw new NotFoundError('Project', input.projectId);
    }

    const attachment = await this.attachmentRepository.findById({
      tenantId: input.tenantId,
      projectId: input.projectId,
      id: input.attachmentId,
    });
    if (!attachment) {
      throw new NotFoundError('ProjectAttachment', input.attachmentId);
    }

    // Confirmation is idempotent: an already ACTIVE attachment is returned
    // without an extra storage HEAD or write.
    if (attachment.status === ProjectAttachmentStatus.ACTIVE) {
      return attachment;
    }

    const head = await this.objectStorage.head({
      tenantId: attachment.tenantId,
      projectId: attachment.projectId,
      key: attachment.objectKey,
    });
    if (!head) {
      throw new ProjectAttachmentObjectMissingError(attachment.id);
    }

    this.assertStoredObjectMatches(attachment, head);

    attachment.activate();
    return this.attachmentRepository.save(attachment);
  }

  private assertStoredObjectMatches(
    attachment: ProjectAttachment,
    head: ObjectStorageHead,
  ): void {
    if (
      typeof head.contentLength === 'number' &&
      head.contentLength !== attachment.contentLength
    ) {
      throw new ProjectAttachmentIntegrityError(
        `contentLength mismatch (expected ${attachment.contentLength}, got ${head.contentLength})`,
      );
    }

    if (head.contentType) {
      const actual = normalizeContentType(head.contentType);
      const expected = normalizeContentType(attachment.contentType);
      if (actual !== expected) {
        throw new ProjectAttachmentIntegrityError(
          `contentType mismatch (expected ${expected}, got ${actual})`,
        );
      }
    }
  }
}

function normalizeContentType(value: string): string {
  return value.split(';')[0]?.trim().toLowerCase() ?? '';
}
