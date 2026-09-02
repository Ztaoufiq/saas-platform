import type { Job } from 'bullmq';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import type { N8nGateway } from '../../core/application/ports/n8n-gateway';
import type { WorkflowRepository } from '../../core/application/ports/workflow.repository';
import { Workflow } from '../../core/domain/workflow.entity';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { N8nWorkflowProcessor } from './n8n-workflow.processor';

describe('N8nWorkflowProcessor', () => {
  const workflowRepository: WorkflowRepository = {
    findById: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    toggleActive: jest.fn(),
    findActiveByEventType: jest.fn(),
  };
  const n8nGateway: N8nGateway = {
    triggerWorkflow: jest.fn(),
  };
  const metrics: MetricsCollector = {
    recordJobProcessed: jest.fn(),
    recordJobFailed: jest.fn(),
    updateQueueDepth: jest.fn(),
    updateBusinessMetrics: jest.fn(),
    recordEmailSent: jest.fn(),
    recordEmailFailed: jest.fn(),
    categorizeError: jest.fn().mockReturnValue('unknown'),
    getMetricsText: jest.fn(),
  };
  const context = new AsyncLocalStorageCorrelationContext();

  const processor = new N8nWorkflowProcessor(
    workflowRepository,
    n8nGateway,
    metrics,
    context,
  );

  const event = {
    type: 'user.registered' as const,
    tenantId: 'tenant-1',
    occurredAt: '2026-08-26T10:00:00.000Z',
    payload: { userId: 'user-1', email: 'john@acme.test' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('triggers matching workflows and reports success', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-1',
      name: 'Audit workflow',
      n8nWorkflowId: 'wf_abc',
      webhookUrl: 'https://n8n.example.com/webhook/abc',
      eventType: 'user.registered',
    });
    (workflowRepository.findActiveByEventType as jest.Mock).mockResolvedValue([
      workflow,
    ]);
    (n8nGateway.triggerWorkflow as jest.Mock).mockResolvedValue({
      success: true,
      executionId: 'exec-1',
    });

    const job = { data: event, id: 'job-1' } as Job<typeof event>;

    await processor.process(job);

    expect(workflowRepository.findActiveByEventType).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      eventType: 'user.registered',
    });
    expect(n8nGateway.triggerWorkflow).toHaveBeenCalledWith({
      webhookUrl: 'https://n8n.example.com/webhook/abc',
      tenantId: 'tenant-1',
      eventType: 'user.registered',
      payload: { userId: 'user-1', email: 'john@acme.test' },
    });
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith(
      'n8n',
      'completed',
    );
  });

  it('does nothing when no active workflows match', async () => {
    (workflowRepository.findActiveByEventType as jest.Mock).mockResolvedValue(
      [],
    );

    const job = { data: event, id: 'job-1' } as Job<typeof event>;

    await processor.process(job);

    expect(n8nGateway.triggerWorkflow).not.toHaveBeenCalled();
    expect(metrics.recordJobProcessed).not.toHaveBeenCalled();
  });

  it('handles multiple workflows and reports partial failures', async () => {
    const wf1 = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-1',
      name: 'Workflow 1',
      n8nWorkflowId: 'wf_1',
      webhookUrl: 'https://n8n.example.com/webhook/1',
      eventType: 'user.registered',
    });
    const wf2 = Workflow.create({
      id: 'wf-2',
      tenantId: 'tenant-1',
      name: 'Workflow 2',
      n8nWorkflowId: 'wf_2',
      webhookUrl: 'https://n8n.example.com/webhook/2',
      eventType: 'user.registered',
    });
    (workflowRepository.findActiveByEventType as jest.Mock).mockResolvedValue([
      wf1,
      wf2,
    ]);
    (n8nGateway.triggerWorkflow as jest.Mock)
      .mockResolvedValueOnce({ success: true, executionId: 'exec-1' })
      .mockResolvedValueOnce({ success: false, error: 'Timeout' });

    const job = { data: event, id: 'job-1' } as Job<typeof event>;

    await processor.process(job);

    expect(n8nGateway.triggerWorkflow).toHaveBeenCalledTimes(2);
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith(
      'n8n',
      'completed',
    );
  });

  it('falls back to an empty payload when the job payload is null', async () => {
    const workflow = Workflow.create({
      id: 'wf-1',
      tenantId: 'tenant-1',
      name: 'Audit workflow',
      n8nWorkflowId: 'wf_abc',
      webhookUrl: 'https://n8n.example.com/webhook/abc',
      eventType: 'user.registered',
    });
    (workflowRepository.findActiveByEventType as jest.Mock).mockResolvedValue([
      workflow,
    ]);
    (n8nGateway.triggerWorkflow as jest.Mock).mockResolvedValue({
      success: true,
      executionId: 'exec-1',
    });

    const job = {
      data: { ...event, payload: null },
      id: 'job-1',
    } as unknown as Job<typeof event>;

    await processor.process(job);

    expect(n8nGateway.triggerWorkflow).toHaveBeenCalledWith({
      webhookUrl: 'https://n8n.example.com/webhook/abc',
      tenantId: 'tenant-1',
      eventType: 'user.registered',
      payload: {},
    });
  });

  it('records failure metrics on error', async () => {
    (workflowRepository.findActiveByEventType as jest.Mock).mockRejectedValue(
      new Error('DB error'),
    );

    const job = { data: event, id: 'job-1' } as Job<typeof event>;

    await expect(processor.process(job)).rejects.toThrow('DB error');
    expect(metrics.recordJobFailed).toHaveBeenCalled();
  });

  it('seeds the correlation context from the job data', async () => {
    let capturedCorrelationId: string | undefined;
    (workflowRepository.findActiveByEventType as jest.Mock).mockImplementation(
      async () => {
        capturedCorrelationId = context.getCorrelationId();
        return [];
      },
    );

    const job = {
      data: { ...event, correlationId: 'corr-n8n-job' },
      id: 'job-corr',
    } as unknown as Job<typeof event>;

    await processor.process(job);

    expect(capturedCorrelationId).toBe('corr-n8n-job');
  });
});
