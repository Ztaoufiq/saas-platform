import type { ProjectAttachment } from '../../domain/project-attachment.entity';
import { NotFoundError } from '../../errors/domain-error';
import { MAX_LIMIT, type CursorPage } from '../ports/pagination';
import type {
  ListProjectAttachmentsParams,
  ProjectAttachmentRepository,
} from '../ports/project-attachment.repository';
import type { ProjectRepository } from '../ports/project.repository';

export class ListProjectAttachmentsUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly attachmentRepository: ProjectAttachmentRepository,
  ) {}

  async execute(
    params: ListProjectAttachmentsParams,
  ): Promise<CursorPage<ProjectAttachment>> {
    const project = await this.projectRepository.findById({
      tenantId: params.tenantId,
      id: params.projectId,
    });
    if (!project) {
      throw new NotFoundError('Project', params.projectId);
    }

    const limit = Math.min(Math.max(params.limit, 1), MAX_LIMIT);
    return this.attachmentRepository.listByProject({ ...params, limit });
  }
}
