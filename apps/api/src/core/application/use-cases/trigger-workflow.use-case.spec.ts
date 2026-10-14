import type { N8nGateway } from '../../application/ports/n8n-gateway';
import type { WorkflowRepository } from '../../application/ports/workflow.repository';
import { Workflow } from '../../domain/workflow.entity';
import { ForbiddenError } from '../../errors/domain-error';
import { N8nWorkflowNotFoundError } from '../../errors/n8n-workflow-not-found.error';
import { TriggerWorkflowUseCase } from './trigger-workflow.use-case';

describe('TriggerWorkflowUseCase', () => {
  const repo: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    findActiveByEventType: jest.fn(),
  };
  const n8nGateway: N8nGateway = { triggerWorkflow: jest.fn() };

  const useCase = new TriggerWorkflowUseCase(repo, n8nGateway);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('triggers the workflow via the n8n gateway', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);
    (n8nGateway.triggerWorkflow as jest.Mock).mockResolvedValue({
      success: true,
      executionId: 'exec-1',
    });

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      workflowId: 'wf-1',
      payload: { userId: 'user-1' },
    });

    expect(result).toEqual({ success: true, executionId: 'exec-1' });
    expect(repo.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: 'wf-1',
    });
    expect(n8nGateway.triggerWorkflow).toHaveBeenCalledWith({
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      tenantId: 'tenant-a',
      eventType: 'user.registered',
      payload: { userId: 'user-1' },
    });
  });

  it('throws N8nWorkflowNotFoundError when workflow is not found', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        workflowId: 'nonexistent',
        payload: {},
      }),
    ).rejects.toBeInstanceOf(N8nWorkflowNotFoundError);
    expect(n8nGateway.triggerWorkflow).not.toHaveBeenCalled();
  });

  it('returns error result when gateway fails', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);
    (n8nGateway.triggerWorkflow as jest.Mock).mockResolvedValue({
      success: false,
      error: 'Connection refused',
    });

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      workflowId: 'wf-1',
      payload: {},
    });

    expect(result).toEqual({
      success: false,
      error: 'Connection refused',
    });
  });

  it('throws ForbiddenError when the workflow is inactive', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      eventType: 'user.registered',
      isActive: false,
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        workflowId: 'wf-1',
        payload: {},
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(n8nGateway.triggerWorkflow).not.toHaveBeenCalled();
  });

  it('throws ForbiddenError when the stored webhook URL is unsafe', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Audit notifications',
      n8nWorkflowId: 'wf_abc123',
      webhookUrl: 'http://127.0.0.1:8080/webhook/abc123',
      eventType: 'user.registered',
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        workflowId: 'wf-1',
        payload: {},
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(n8nGateway.triggerWorkflow).not.toHaveBeenCalled();
  });

  it('throws ForbiddenError before any network call when workflow is inactive', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Inactive',
      n8nWorkflowId: 'wf_1',
      webhookUrl: 'https://n8n.example.com/webhook/1',
      eventType: 'user.registered',
      isActive: false,
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        workflowId: 'wf-1',
        payload: {},
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(n8nGateway.triggerWorkflow).not.toHaveBeenCalled();
  });

  it('throws ForbiddenError before network call for unsafe URL even if active', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'Unsafe',
      n8nWorkflowId: 'wf_1',
      webhookUrl: 'http://192.168.0.1/webhook',
      eventType: 'user.registered',
      isActive: true,
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        workflowId: 'wf-1',
        payload: {},
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(n8nGateway.triggerWorkflow).not.toHaveBeenCalled();
  });

  it('triggers only for active workflow loaded scoped by tenantId', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-a',
      name: 'W',
      n8nWorkflowId: 'wf_1',
      webhookUrl: 'https://n8n.example.com/webhook/1',
      eventType: 'user.registered',
      isActive: true,
    });
    (repo.findById as jest.Mock).mockResolvedValue(workflow);
    (n8nGateway.triggerWorkflow as jest.Mock).mockResolvedValue({ success: true });

    await useCase.execute({
      tenantId: 'tenant-a',
      workflowId: 'wf-1',
      payload: { foo: 'bar' },
    });

    expect(repo.findById).toHaveBeenCalledWith({ tenantId: 'tenant-a', id: 'wf-1' });
  });
});
