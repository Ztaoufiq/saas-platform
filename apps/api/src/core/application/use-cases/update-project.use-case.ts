import { Project } from '../../domain/project.entity';
import { ConflictError, NotFoundError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { ProjectRepository } from '../ports/project.repository';

export class UpdateProjectUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    id: string;
    name?: string;
    slug?: string;
    description?: string | null;
  }): Promise<Project> {
    const project = await this.projectRepository.findById({
      tenantId: input.tenantId,
      id: input.id,
    });
    if (!project) {
      throw new NotFoundError('Project', input.id);
    }

    if (input.slug !== undefined && input.slug !== project.slug) {
      const existingBySlug = await this.projectRepository.findBySlug({
        tenantId: input.tenantId,
        slug: input.slug,
      });
      if (existingBySlug && existingBySlug.id !== project.id) {
        throw new ConflictError(
          'Project',
          `slug "${input.slug}" déjà utilisé dans ce tenant`,
        );
      }
    }

    const previous = {
      name: project.name,
      slug: project.slug,
      description: project.description,
    };

    if (input.name !== undefined) {
      project.rename(input.name);
    }
    if (input.slug !== undefined) {
      project.changeSlug(input.slug);
    }
    if (input.description !== undefined) {
      project.updateDescription(input.description);
    }

    const changed =
      project.name !== previous.name ||
      project.slug !== previous.slug ||
      project.description !== previous.description;

    const updated = changed
      ? await this.projectRepository.save(project)
      : project;

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'UPDATE',
      resource: 'project',
      payload: { projectId: input.id },
    });

    return updated;
  }
}
