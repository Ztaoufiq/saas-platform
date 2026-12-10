import { NotFoundError } from '../../errors/domain-error';
import type { ObjectStorage } from '../ports/object-storage';
import type { ProjectAttachmentRepository } from '../ports/project-attachment.repository';
import type { ProjectRepository } from '../ports/project.repository';

export interface DeleteProjectAttachmentInput {
  tenantId: string;
  projectId: string;
  id: string;
}

export class DeleteProjectAttachmentUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly attachmentRepository: ProjectAttachmentRepository,
    private readonly objectStorage: ObjectStorage,
  ) {}

  async execute(input: DeleteProjectAttachmentInput): Promise<void> {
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
      id: input.id,
    });
    if (!attachment) {
      throw new NotFoundError('ProjectAttachment', input.id);
    }

    // Delete object first, then the row. S3 deletions are idempotent, so a DB
    // failure leaves the row in place and a retry re-deletes harmlessly.
    // Deleting the row first could orphan the object forever if S3 then failed.
    await this.objectStorage.delete({
      tenantId: attachment.tenantId,
      projectId: attachment.projectId,
      key: attachment.objectKey,
    });

    await this.attachmentRepository.delete({
      tenantId: input.tenantId,
      projectId: input.projectId,
      id: input.id,
    });
  }
}
