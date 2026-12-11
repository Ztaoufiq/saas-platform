import { DomainError, NotFoundError } from '../../errors/domain-error';
import type { ObjectStorage } from '../ports/object-storage';
import type { ProjectAttachmentRepository } from '../ports/project-attachment.repository';
import type { ProjectRepository } from '../ports/project.repository';

export const DEFAULT_ATTACHMENT_MAX_AGE_MINUTES = 30;

export interface CleanupExpiredProjectAttachmentsInput {
  tenantId: string;
  projectId: string;
  /** Reference instant; defaults to now. */
  now?: Date;
  /** PENDING attachments older than this are considered orphans. */
  maxAgeMinutes?: number;
}

export class CleanupExpiredProjectAttachmentsUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly attachmentRepository: ProjectAttachmentRepository,
    private readonly objectStorage: ObjectStorage,
  ) {}

  async execute(
    input: CleanupExpiredProjectAttachmentsInput,
  ): Promise<number> {
    const project = await this.projectRepository.findById({
      tenantId: input.tenantId,
      id: input.projectId,
    });
    if (!project) {
      throw new NotFoundError('Project', input.projectId);
    }

    const now = input.now ?? new Date();
    const maxAgeMinutes =
      input.maxAgeMinutes ?? DEFAULT_ATTACHMENT_MAX_AGE_MINUTES;
    if (!Number.isInteger(maxAgeMinutes) || maxAgeMinutes < 0) {
      throw new DomainError(
        'maxAgeMinutes must be a non-negative integer',
        'PROJECT_ATTACHMENT.INVALID',
      );
    }

    const createdBefore = new Date(now.getTime() - maxAgeMinutes * 60_000);
    const orphans = await this.attachmentRepository.listPendingOlderThan({
      tenantId: input.tenantId,
      projectId: input.projectId,
      createdBefore,
    });

    // S3 deletions are idempotent: deleting the object first keeps the row as
    // the retry marker if the DB deletion fails.
    for (const attachment of orphans) {
      await this.objectStorage.delete({
        tenantId: attachment.tenantId,
        projectId: attachment.projectId,
        key: attachment.objectKey,
      });
      await this.attachmentRepository.delete({
        tenantId: attachment.tenantId,
        projectId: attachment.projectId,
        id: attachment.id,
      });
    }

    return orphans.length;
  }
}
