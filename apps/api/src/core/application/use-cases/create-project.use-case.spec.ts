import type { ProjectRepository } from '../../application/ports/project.repository';
import type { AuditGateway } from '../../application/ports/audit-gateway';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../../application/ports/domain-event-publisher';
import type { TransactionManager } from '../../application/ports/transaction-manager';
import { Project } from '../../domain/project.entity';
import { ConflictError } from '../../errors/domain-error';
import { CreateProjectUseCase } from './create-project.use-case';

describe('CreateProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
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

  it('crée un projet quand le slug est libre dans le tenant', async () => {
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    const project = Project.create({
      id: '1',
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });
    (repo.create as jest.Mock).mockResolvedValue(project);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });

    expect(result).toBe(project);
    expect(repo.findBySlug).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      slug: 'website-redesign',
    });
    // The persistence + outbox publish run inside the transaction...
    expect(transactionManager.runInTransaction).toHaveBeenCalledTimes(1);
    expect(repo.create).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
    });
    // ...while the audit emit happens after (outside the transaction).
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'CREATE',
      resource: 'project',
      payload: { projectId: '1' },
    });
    expect(domainEventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith({
      type: DOMAIN_EVENT_TYPES.PROJECT_CREATED,
      tenantId: 'tenant-a',
      occurredAt: expect.any(String),
      payload: {
        projectId: '1',
        name: 'Website redesign',
        slug: 'website-redesign',
      },
    });
  });

  it('lève un ConflictError si le slug existe déjà dans le tenant', async () => {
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
    expect(repo.create).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });
});
