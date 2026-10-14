import type { AuditGateway } from '../../application/ports/audit-gateway';
import type { WorkflowRepository } from '../../application/ports/workflow.repository';
import { Workflow } from '../../domain/workflow.entity';
import { CreateWorkflowUseCase } from './create-workflow.use-case';

describe('CreateWorkflowUseCase', () => {
  const repo: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    findActiveByEventType: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new CreateWorkflowUseCase(repo, auditGateway);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates a workflow and emits an audit log', async () => {
    const saved = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });
    (repo.save as jest.Mock).mockResolvedValue(saved);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });

    expect(result).toBe(saved);
    expect(repo.save).toHaveBeenCalledTimes(1);
    const entity = (repo.save as jest.Mock).mock.calls[0][0] as Workflow;
    expect(entity).toBeInstanceOf(Workflow);
    expect(entity).toMatchObject({
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
      isActive: true,
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'CREATE',
      resource: 'n8n_workflow',
      payload: { workflowId: 'wf-1' },
    });
  });

  it('propagates repository errors', async () => {
    (repo.save as jest.Mock).mockRejectedValue(new Error('DB error'));

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        name: 'Test',
        n8nWorkflowId: 'wf_1',
        webhookUrl: 'https://n8n.example.com/webhook/1',
        eventType: 'user.registered',
      }),
    ).rejects.toThrow('DB error');
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('creates entity with version 0 before saving and audits using saved.id', async () => {
    const saved = Workflow.create({
      id: 'wf-saved',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
      version: 1,
    });
    (repo.save as jest.Mock).mockResolvedValue(saved);

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'actor',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });

    const entity = (repo.save as jest.Mock).mock.calls[0][0] as Workflow;
    expect(entity.version).toBe(0);
    expect(auditGateway.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { workflowId: 'wf-saved' },
      }),
    );
  });
});
