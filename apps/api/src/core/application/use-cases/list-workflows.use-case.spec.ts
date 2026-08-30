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

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns a paginated page of workflows for the tenant', async () => {
    (repo.list as jest.Mock).mockResolvedValue({
      items: workflows,
      nextCursor: null,
    });

    const result = await useCase.execute({ tenantId: 'tenant-a', limit: 20 });

    expect(result).toEqual({ items: workflows, nextCursor: null });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 20 });
  });

  it('bounds the limit between 1 and 100', async () => {
    (repo.list as jest.Mock).mockResolvedValue({ items: [], nextCursor: null });

    await useCase.execute({ tenantId: 'tenant-a', limit: 500 });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 100 });

    await useCase.execute({ tenantId: 'tenant-a', limit: 0 });
    expect(repo.list).toHaveBeenCalledWith({ tenantId: 'tenant-a', limit: 1 });
  });

  it('returns an empty page when no workflows exist', async () => {
    (repo.list as jest.Mock).mockResolvedValue({ items: [], nextCursor: null });

    const result = await useCase.execute({ tenantId: 'tenant-a', limit: 20 });

    expect(result).toEqual({ items: [], nextCursor: null });
  });
});
