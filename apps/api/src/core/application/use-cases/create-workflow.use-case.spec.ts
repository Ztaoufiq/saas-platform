import type { AuditGateway } from '../../application/ports/audit-gateway';
import type { WorkflowRepository } from '../../application/ports/workflow.repository';
import { Workflow } from '../../domain/workflow.entity';
import { CreateWorkflowUseCase } from './create-workflow.use-case';

describe('CreateWorkflowUseCase', () => {
  const repo: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    toggleActive: jest.fn(),
    findActiveByEventType: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new CreateWorkflowUseCase(repo, auditGateway);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates a workflow and emits an audit log', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });
    (repo.create as jest.Mock).mockResolvedValue(workflow);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });

    expect(result).toBe(workflow);
    expect(repo.create).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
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
    (repo.create as jest.Mock).mockRejectedValue(new Error('DB error'));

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
});
