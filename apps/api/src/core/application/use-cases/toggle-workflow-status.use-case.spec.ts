import type { AuditGateway } from '../../application/ports/audit-gateway';
import type { WorkflowRepository } from '../../application/ports/workflow.repository';
import { Workflow } from '../../domain/workflow.entity';
import { N8nWorkflowNotFoundError } from '../../errors/n8n-workflow-not-found.error';
import { ToggleWorkflowStatusUseCase } from './toggle-workflow-status.use-case';

describe('ToggleWorkflowStatusUseCase', () => {
  const repo: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    findActiveByEventType: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new ToggleWorkflowStatusUseCase(repo, auditGateway);

  beforeEach(() => {
    jest.clearAllMocks();
    (repo.save as jest.Mock).mockImplementation(async (workflow: Workflow) => workflow);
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
    (repo.findById as jest.Mock).mockResolvedValue(existing);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      workflowId: 'wf-1',
    });

    expect(result.isActive).toBe(false);
    expect(repo.findById).toHaveBeenCalledTimes(1);
    expect(repo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'wf-1',
    });
    expect(repo.save).toHaveBeenCalledTimes(1);
    const savedEntity = (repo.save as jest.Mock).mock.calls[0][0] as Workflow;
    expect(savedEntity.isActive).toBe(false);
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
    expect(repo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'nonexistent',
    });
    expect(repo.save).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('does not call save if workflow is not found (404 before mutation)', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        workflowId: 'wf-x',
      }),
    ).rejects.toThrow(N8nWorkflowNotFoundError);
    expect(repo.save).not.toHaveBeenCalled();
  });
});
