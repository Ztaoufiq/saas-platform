import type { AuditGateway } from '../../application/ports/audit-gateway';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../../application/ports/domain-event-publisher';
import type { ProjectRepository } from '../../application/ports/project.repository';
import type { TransactionManager } from '../../application/ports/transaction-manager';
import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import { CreateProjectUseCase } from './create-project.use-case';

describe('CreateProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };
  const domainEventPublisher: DomainEventPublisher = {
    publish: jest.fn(),
  };
  const transactionManager: TransactionManager = {
    runInTransaction: jest.fn((fn) => fn({})),
  };

  const useCase = new CreateProjectUseCase(
    repo,
    auditGateway,
    domainEventPublisher,
    transactionManager,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens, saves and flushes project.created inside the transaction', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    // `save` returns a freshly rehydrated instance (empty event buffer), just
    // like the TypeORM adapter: publishing it instead of the mutated entity
    // would silently drop `project.created`.
    (repo.save as jest.Mock).mockImplementation(async (project: Project) =>
      Project.create({
        id: project.id,
        tenantId: project.tenantId,
        name: project.name,
        slug: project.slug,
        description: project.description,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        version: project.version + 1,
      }),
    );

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });

    expect(result).toBeInstanceOf(Project);
    expect(result.tenantId).toBe('tenant-a');
    expect(result.name).toBe('Website redesign');
    expect(repo.findBySlug).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      slug: 'website-redesign',
    });
    // The persistence + outbox publish run inside the transaction...
    expect(transactionManager.runInTransaction).toHaveBeenCalledTimes(1);
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        description: 'Marketing site revamp',
      }),
    );
    // ...while the audit emit happens after (outside the transaction).
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'CREATE',
      resource: 'project',
      payload: { projectId: result.id },
    });
    expect(domainEventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith({
      type: DOMAIN_EVENT_TYPES.PROJECT_CREATED,
      tenantId: 'tenant-a',
      occurredAt: expect.any(String),
      payload: {
        projectId: result.id,
        name: 'Website redesign',
        slug: 'website-redesign',
      },
    });

    const savedArg = (repo.save as jest.Mock).mock.calls[0][0] as Project;
    expect(result).not.toBe(savedArg);
    expect((repo.save as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      (domainEventPublisher.publish as jest.Mock).mock.invocationCallOrder[0]!,
    );
  });

  it('defaults the description to null', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    (repo.save as jest.Mock).mockImplementation(async (project: Project) => project);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      name: 'Website redesign',
      slug: 'website-redesign',
    });

    expect(result.description).toBeNull();
  });

  it('throws a ConflictError when the slug already exists in the tenant', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(
      Project.create({
        id: '1',
        tenantId: 'tenant-a',
        name: 'Website redesign',
        slug: 'website-redesign',
        description: null,
      }),
    );

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        name: 'Other project',
        slug: 'website-redesign',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.save).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });
});
