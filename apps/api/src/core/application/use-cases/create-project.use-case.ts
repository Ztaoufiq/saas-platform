import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { ProjectRepository } from '../ports/project.repository';

export class CreateProjectUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    name: string;
    slug: string;
    description?: string | null;
  }): Promise<Project> {
    const existing = await this.projectRepository.findBySlug({
      tenantId: input.tenantId,
      slug: input.slug,
    });
    if (existing) {
      throw new ConflictError(
        'Project',
        `slug "${input.slug}" déjà utilisé dans ce tenant`,
      );
    }

    const project = await this.projectRepository.create({
      tenantId: input.tenantId,
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
    });

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'CREATE',
      resource: 'project',
      payload: { projectId: project.id },
    });

    return project;
  }
}
