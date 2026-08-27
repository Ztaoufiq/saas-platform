import type { AuditGateway } from '../../application/ports/audit-gateway';
import type { WorkflowRepository } from '../../application/ports/workflow.repository';
import { Workflow } from '../../domain/workflow.entity';
import { N8nWorkflowNotFoundError } from '../../errors/n8n-workflow-not-found.error';
import { ToggleWorkflowStatusUseCase } from './toggle-workflow-status.use-case';

describe('ToggleWorkflowStatusUseCase', () => {
  const repo: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    toggleActive: jest.fn(),
    findActiveByEventType: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new ToggleWorkflowStatusUseCase(repo, auditGateway);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('toggles the workflow active status and emits audit', async () => {
    const existing = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
      isActive: true,
    });
    const toggled = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
      isActive: false,
    });
    (repo.findById as jest.Mock).mockResolvedValue(existing);
    (repo.toggleActive as jest.Mock).mockResolvedValue(toggled);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      workflowId: 'wf-1',
    });

    expect(result.isActive).toBe(false);
    expect(repo.toggleActive).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'wf-1',
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'UPDATE',
      resource: 'n8n_workflow',
      payload: { workflowId: 'wf-1', isActive: false },
    });
  });

  it('throws N8nWorkflowNotFoundError when workflow does not exist', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        workflowId: 'nonexistent',
      }),
    ).rejects.toBeInstanceOf(N8nWorkflowNotFoundError);
    expect(repo.toggleActive).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });
});
