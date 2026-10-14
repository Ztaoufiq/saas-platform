import type { Repository } from 'typeorm';
import { ConflictError } from '../../../core/errors/domain-error';
import { N8nWorkflowNotFoundError } from '../../../core/errors/n8n-workflow-not-found.error';
import { Workflow } from '../../../core/domain/workflow.entity';
import { TransactionContextStorage } from './transaction-context';
import { TypeOrmWorkflowRepository } from './workflow.repository';
import { WorkflowEntity } from './workflow.entity';

const baseRow = (overrides: Partial<WorkflowEntity> = {}): WorkflowEntity =>
  ({
    id: 'wf-1',
    tenantId: 'tenant-a',
    name: 'Audit notifications',
    n8nWorkflowId: 'wf_abc123',
    webhookUrl: 'https://n8n.example.com/webhook/abc123',
    eventType: 'user.registered',
    isActive: true,
    version: 1,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as WorkflowEntity;

const newWorkflow = (version: number): Workflow =>
  Workflow.create({
    id: 'wf-1',
    tenantId: 'tenant-a',
    name: 'Audit notifications',
    n8nWorkflowId: 'wf_abc123',
    webhookUrl: 'https://n8n.example.com/webhook/abc123',
    eventType: 'user.registered',
    version,
  });

describe('TypeOrmWorkflowRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    find: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmWorkflowRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      find: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmWorkflowRepository(
      repoMock as unknown as Repository<WorkflowEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  it('inserts when version is 0 and returns the persisted domain entity', async () => {
    repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'wf-1' }] });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));

    const result = await repository.save(newWorkflow(0));

    expect(repoMock.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-a', version: 1 }),
    );
    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'wf-1', tenantId: 'tenant-a' },
    });
    expect(result).toBeInstanceOf(Workflow);
    expect(result.version).toBe(1);
  });

  it('updates with a tenant-scoped, version-scoped criteria', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

    const result = await repository.save(newWorkflow(1));

    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'wf-1', tenantId: 'tenant-a', version: 1 },
      expect.objectContaining({ version: 2 }),
    );
    expect(result.version).toBe(2);
  });

  it('rejects with ConflictError on an optimistic lock mismatch', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });

    await expect(repository.save(newWorkflow(1))).rejects.toMatchObject({
      code: 'WORKFLOW.CONFLICT',
    });
    await expect(repository.save(newWorkflow(1))).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(repoMock.findOne).not.toHaveBeenCalled();
  });

  it('rejects with N8nWorkflowNotFoundError when the reloaded row is missing', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(null);

    await expect(repository.save(newWorkflow(1))).rejects.toBeInstanceOf(
      N8nWorkflowNotFoundError,
    );
    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'wf-1', tenantId: 'tenant-a' },
    });
  });

  it('scopes findById by tenantId and returns null when missing', async () => {
    repoMock.findOne.mockResolvedValue(null);

    const result = await repository.findById({
      tenantId: 'tenant-a',
      id: 'wf-1',
    });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'wf-1', tenantId: 'tenant-a' },
    });
    expect(result).toBeNull();
  });

  it('scopes findActiveByEventType by tenantId', async () => {
    repoMock.find.mockResolvedValue([baseRow()]);

    const result = await repository.findActiveByEventType({
      tenantId: 'tenant-a',
      eventType: 'user.registered',
    });

    expect(repoMock.find).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-a',
        eventType: 'user.registered',
        isActive: true,
      },
    });
    expect(result).toHaveLength(1);
  });

  it('finds entity by id scoped by tenantId and maps to domain', async () => {
    repoMock.findOne.mockResolvedValue(baseRow({ id: 'wf-42' }));
    const result = await repository.findById({
      tenantId: 'tenant-a',
      id: 'wf-42',
    });
    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'wf-42', tenantId: 'tenant-a' },
    });
    expect(result).toBeInstanceOf(Workflow);
    expect(result?.id).toBe('wf-42');
  });

  it('insert sets version to 1 and writes tenantId', async () => {
    repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'wf-1' }] });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));
    await repository.save(newWorkflow(0));
    expect(repoMock.insert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'wf-1', tenantId: 'tenant-a', version: 1 }),
    );
  });

  it('update uses WHERE (id, tenantId, version) and sets version+1', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 5 }));
    const wf = newWorkflow(4);
    const res = await repository.save(wf);
    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'wf-1', tenantId: 'tenant-a', version: 4 },
      expect.objectContaining({ version: 5 }),
    );
    expect(res.version).toBe(5);
  });

  it('conflict: affected 0 throws ConflictError with code WORKFLOW.CONFLICT', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });
    await expect(repository.save(newWorkflow(1))).rejects.toMatchObject({
      code: 'WORKFLOW.CONFLICT',
    });
  });

  it('post-write findOne returns null → throws N8nWorkflowNotFoundError', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(null);
    await expect(repository.save(newWorkflow(2))).rejects.toBeInstanceOf(
      N8nWorkflowNotFoundError,
    );
  });

  it('inter-tenant isolation: update scoped to tenantId so cross-tenant match yields conflict', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });
    const wf = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-b',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
      version: 1,
    });
    await expect(repository.save(wf)).rejects.toBeInstanceOf(ConflictError);
    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'wf-1', tenantId: 'tenant-b', version: 1 },
      expect.any(Object),
    );
  });

  it('findActiveByEventType returns empty array when none match', async () => {
    repoMock.find.mockResolvedValue([]);
    const res = await repository.findActiveByEventType({
      tenantId: 'tenant-a',
      eventType: 'project.created',
    });
    expect(res).toEqual([]);
  });

  it('returns mapped domain when findById finds row', async () => {
    const row = baseRow({ isActive: false });
    repoMock.findOne.mockResolvedValue(row);
    const res = await repository.findById({ tenantId: 'tenant-a', id: 'wf-1' });
    expect(res).toBeInstanceOf(Workflow);
    expect(res?.isActive).toBe(false);
  });
});
