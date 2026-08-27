import type { WorkflowRepository } from '../../application/ports/workflow.repository';
import { Workflow } from '../../domain/workflow.entity';
import { ListWorkflowsUseCase } from './list-workflows.use-case';

describe('ListWorkflowsUseCase', () => {
  const repo: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    toggleActive: jest.fn(),
    findActiveByEventType: jest.fn(),
  };

  const useCase = new ListWorkflowsUseCase(repo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns workflows for the tenant', async () => {
    const workflows = [
      Workflow.create({
        id: 'wf-1',
        tenantId: 'tenant-a',
        name: 'Workflow 1',
        n8nWorkflowId: 'wf_1',
        webhookUrl: 'https://n8n.example.com/webhook/1',
        eventType: 'user.registered',
      }),
    ];
    (repo.list as jest.Mock).mockResolvedValue(workflows);

    const result = await useCase.execute({ tenantId: 'tenant-a' });

    expect(result).toEqual(workflows);
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a' });
  });

  it('returns empty array when no workflows exist', async () => {
    (repo.list as jest.Mock).mockResolvedValue([]);

    const result = await useCase.execute({ tenantId: 'tenant-a' });

    expect(result).toEqual([]);
  });
});
