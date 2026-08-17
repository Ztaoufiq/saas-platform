import { NotFoundError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { ProjectRepository } from '../ports/project.repository';

export class DeleteProjectUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    id: string;
  }): Promise<void> {
    const { tenantId, id } = input;
    const project = await this.projectRepository.findById({ tenantId, id });
    if (!project) {
      throw new NotFoundError('Project', input.id);
    }

    await this.projectRepository.delete({ tenantId, id });

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'DELETE',
      resource: 'project',
      payload: { projectId: input.id },
    });
  }
}
