import { ProjectAttachment } from '../../domain/project-attachment.entity';
import { NotFoundError } from '../../errors/domain-error';
import type {
  ObjectStorage,
  PresignedUpload,
} from '../ports/object-storage';
import type { ProjectAttachmentRepository } from '../ports/project-attachment.repository';
import type { ProjectRepository } from '../ports/project.repository';

export interface CreateProjectAttachmentInput {
  tenantId: string;
  projectId: string;
  fileName: string;
  contentType: string;
  contentLength: number;
  checksumSha256: string;
  expiresInSeconds?: number;
}

export interface CreateProjectAttachmentResult {
  attachment: ProjectAttachment;
  upload: PresignedUpload;
}

export class CreateProjectAttachmentUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly attachmentRepository: ProjectAttachmentRepository,
    private readonly objectStorage: ObjectStorage,
  ) {}

  async execute(
    input: CreateProjectAttachmentInput,
  ): Promise<CreateProjectAttachmentResult> {
    const project = await this.projectRepository.findById({
      tenantId: input.tenantId,
      id: input.projectId,
    });
    if (!project) {
      throw new NotFoundError('Project', input.projectId);
    }

    // The attachment id (and therefore the storage key) is always generated
    // server-side; no id/key is ever accepted from the caller.
    const attachment = ProjectAttachment.create({
      tenantId: input.tenantId,
      projectId: input.projectId,
      fileName: input.fileName,
      contentType: input.contentType,
      contentLength: input.contentLength,
      checksumSha256: input.checksumSha256,
    });

    const upload = await this.objectStorage.presignPut({
      tenantId: attachment.tenantId,
      projectId: attachment.projectId,
      attachmentId: attachment.id,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      contentLength: attachment.contentLength,
      checksumSha256: attachment.checksumSha256,
      ...(input.expiresInSeconds !== undefined
        ? { expiresInSeconds: input.expiresInSeconds }
        : {}),
    });

    const saved = await this.attachmentRepository.save(attachment);

    return { attachment: saved, upload };
  }
}
