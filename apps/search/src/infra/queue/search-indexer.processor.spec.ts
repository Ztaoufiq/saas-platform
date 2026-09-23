import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import type { IndexEventUseCase } from '../../core/application/use-cases/index-event.use-case';
import type { SearchIndexedEvent } from '../../core/domain/search-indexed-event';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { SearchIndexerProcessor } from './search-indexer.processor';

const event = {
  type: 'project.created' as const,
  tenantId: 'tenant-1',
  occurredAt: '2026-09-02T10:00:00.000Z',
  payload: { projectId: 'project-42', name: 'Acme' },
};

describe('SearchIndexerProcessor', () => {
  const indexEvent: IndexEventUseCase = {
    execute: jest.fn(),
  } as unknown as IndexEventUseCase;
  const metrics: MetricsCollector = {
    recordJobProcessed: jest.fn(),
    recordJobFailed: jest.fn(),
    updateQueueDepth: jest.fn(),
    incSearchIndexed: jest.fn(),
    recordSearchReconcileLag: jest.fn(),
    categorizeError: jest.fn().mockReturnValue('unknown'),
    getMetricsText: jest.fn(),
  };
  const context = new AsyncLocalStorageCorrelationContext();

  const processor = new SearchIndexerProcessor(indexEvent, metrics, context);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delegates indexable events to the use case', async () => {
    (indexEvent.execute as jest.Mock).mockResolvedValue('indexed');

    const job = { data: event, id: 'job-1' } as unknown as Job<SearchIndexedEvent>;

    await processor.process(job);

    expect(indexEvent.execute).toHaveBeenCalledWith(event);
    // 'indexed' is recorded by the use case; the processor must not double-count.
    expect(metrics.recordJobProcessed).not.toHaveBeenCalledWith(
      QUEUES.SEARCH,
      'indexed',
    );
  });

  it('records a duplicate outcome when the use case reports a replay', async () => {
    (indexEvent.execute as jest.Mock).mockResolvedValue('duplicate');

    const job = { data: event, id: 'job-1' } as unknown as Job<SearchIndexedEvent>;

    await processor.process(job);

    expect(metrics.recordJobProcessed).toHaveBeenCalledWith(
      QUEUES.SEARCH,
      'duplicate',
    );
  });

  it('skips non-indexable event types without failing the job', async () => {
    const job = {
      data: {
        ...event,
        type: 'subscription.created',
        payload: { subscriptionId: 'sub-1' },
      },
      id: 'job-2',
    } as unknown as Job<SearchIndexedEvent>;

    await processor.process(job);

    expect(indexEvent.execute).not.toHaveBeenCalled();
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith(
      QUEUES.SEARCH,
      'skipped_non_indexable',
    );
  });

  it('fails malformed jobs (missing event type) instead of acking silently', async () => {
    const job = {
      data: { tenantId: 'tenant-1', payload: {} } as SearchIndexedEvent,
      id: 'job-bad',
    } as unknown as Job<SearchIndexedEvent>;

    await expect(processor.process(job)).rejects.toThrow(/malformed/);
    expect(indexEvent.execute).not.toHaveBeenCalled();
    expect(metrics.recordJobFailed).toHaveBeenCalledWith(QUEUES.SEARCH, 'unknown');
  });

  it('fails jobs with a null payload', async () => {
    const job = {
      data: null,
      id: 'job-null',
    } as unknown as Job<SearchIndexedEvent>;

    await expect(processor.process(job)).rejects.toThrow(/malformed/);
    expect(metrics.recordJobFailed).toHaveBeenCalled();
  });

  it('records failure metrics and rethrows on error', async () => {
    (indexEvent.execute as jest.Mock).mockRejectedValue(new Error('ES down'));
    (metrics.categorizeError as jest.Mock).mockReturnValue('connection_refused');

    const job = { data: event, id: 'job-3' } as unknown as Job<SearchIndexedEvent>;

    await expect(processor.process(job)).rejects.toThrow('ES down');
    expect(metrics.recordJobFailed).toHaveBeenCalledWith(
      QUEUES.SEARCH,
      'connection_refused',
    );
  });

  it('seeds the correlation context from the job data', async () => {
    let capturedCorrelationId: string | undefined;
    (indexEvent.execute as jest.Mock).mockImplementation(async () => {
      capturedCorrelationId = context.getCorrelationId();
      return 'indexed';
    });

    const job = {
      data: { ...event, correlationId: 'corr-search-job' },
      id: 'job-corr',
    } as unknown as Job<SearchIndexedEvent>;

    await processor.process(job);

    expect(capturedCorrelationId).toBe('corr-search-job');
  });
});