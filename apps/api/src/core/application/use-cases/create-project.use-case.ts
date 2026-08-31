import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../ports/domain-event-publisher';
import type { ProjectRepository } from '../ports/project.repository';
import type { TransactionManager } from '../ports/transaction-manager';

export class CreateProjectUseCase {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly auditGateway: AuditGateway,
    private readonly domainEventPublisher: DomainEventPublisher,
    private readonly transactionManager: TransactionManager,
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

    const project = await this.transactionManager.runInTransaction(async () => {
      const created = await this.projectRepository.create({
        tenantId: input.tenantId,
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
      });

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.PROJECT_CREATED,
        tenantId: input.tenantId,
        occurredAt: new Date().toISOString(),
        payload: {
          projectId: created.id,
          name: created.name,
          slug: created.slug,
        },
      });

      return created;
    });

    // Audit is an asynchronous side effect (BullMQ queue) and must NOT live in
    // the SQL transaction: the outbox entry and the business entity are the
    // source of truth. Audit best-effort stays after commit.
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
