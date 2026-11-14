import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import { publishRecordedEvents } from '../domain-events/publish-recorded-events';
import type { AuditGateway } from '../ports/audit-gateway';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';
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
      const entity = Project.open({
        tenantId: input.tenantId,
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
      });

      const saved = await this.projectRepository.save(entity);
      // The events are recorded on `entity` (the mutated instance); `save`
      // returns a freshly rehydrated instance whose event buffer is empty.
      await publishRecordedEvents(entity, this.domainEventPublisher);
      return saved;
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
