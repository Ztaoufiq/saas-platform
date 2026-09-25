import type { Job, Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { QUEUES } from '@saas/shared';
import type { CorrelationContext } from '../../core/application/ports/correlation-context';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import type { SearchSourceRepository } from '../../core/application/ports/search-source.repository';
import type { ReconcileIndexUseCase } from '../../core/application/use-cases/reconcile-index.use-case';
import { SearchReconcileProcessor } from './search-reconcile.processor';

describe('SearchReconcileProcessor', () => {
  const queue = {
    upsertJobScheduler: jest.fn(),
    add: jest.fn(),
  } as unknown as Queue;
  const sourceRepository: SearchSourceRepository = {
    listForTenant: jest.fn(),
    listTenantIds: jest.fn(),
  };
  const reconcileIndex = {
    execute: jest.fn(),
  } as unknown as ReconcileIndexUseCase;
  const metrics: MetricsCollector = {
    recordJobProcessed: jest.fn(),
    recordJobFailed: jest.fn(),
    updateQueueDepth: jest.fn(),
    incSearchIndexed: jest.fn(),
    recordSearchReconcileLag: jest.fn(),
    categorizeError: jest.fn().mockReturnValue('unknown'),
    getMetricsText: jest.fn(),
  };
  const correlationContext: CorrelationContext = {
    getCorrelationId: jest.fn(),
    runWithCorrelationId: jest.fn(
      async <T>(_id: string | undefined, fn: () => Promise<T>): Promise<T> =>
        fn(),
    ),
  };

  const config = new ConfigService({
    SEARCH_REINDEX_INTERVAL_MS: '5000',
    SEARCH_REINDEX_BATCH_SIZE: '10',
  });

  const processorDependencies = [
    queue,
    sourceRepository,
    reconcileIndex,
    metrics,
    correlationContext,
    config,
  ] as const;

  let processor: SearchReconcileProcessor;

  const tickJob = { id: 'job-1', data: {} } as Job;

  beforeEach(() => {
    jest.clearAllMocks();
    processor = new SearchReconcileProcessor(...processorDependencies);
  });

  afterEach(() => {
    processor.onModuleDestroy();
    jest.useRealTimers();
  });

  it('installs the schedule on module init with the configured interval', async () => {
    processor.onModuleInit();
    await jest.runAllTicks();

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'search-reconcile',
      { every: 5000 },
      {
        name: 'reconcile-tick',
        opts: { removeOnComplete: true, removeOnFail: true },
      },
    );
  });

  it('never chains ticks: a run installs no extra job', async () => {
    (sourceRepository.listTenantIds as jest.Mock).mockResolvedValue([]);

    await processor.process(tickJob);

    expect(queue.add).not.toHaveBeenCalled();
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('upserts the same fixed schedule id on repeated boots (no duplicate chain)', async () => {
    processor.onModuleInit();
    await jest.runAllTicks();
    processor.onModuleInit();
    await jest.runAllTicks();

    const schedulerIds = (queue.upsertJobScheduler as jest.Mock).mock.calls.map(
      (call) => call[0],
    );
    expect(schedulerIds).toEqual(['search-reconcile', 'search-reconcile']);
    expect(new Set(schedulerIds).size).toBe(1);
  });

  it('retries the schedule install after a Redis failure', async () => {
    jest.useFakeTimers();
    (queue.upsertJobScheduler as jest.Mock)
      .mockRejectedValueOnce(new Error('redis down'))
      .mockResolvedValueOnce(undefined);

    processor.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);

    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(5000);

    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(2);
    expect((queue.upsertJobScheduler as jest.Mock).mock.calls[1]?.[0]).toBe(
      'search-reconcile',
    );
  });

  it('backs off exponentially up to a one minute ceiling', async () => {
    jest.useFakeTimers();
    (queue.upsertJobScheduler as jest.Mock).mockRejectedValue(
      new Error('redis down'),
    );

    processor.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);

    for (const [elapsedMs, expectedAttempts] of [
      [5000, 2],
      [15000, 3],
      [30000, 4],
      [60000, 5],
      [60000, 6],
    ] as const) {
      await jest.advanceTimersByTimeAsync(elapsedMs);
      expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(expectedAttempts);
    }
  });

  it('stops retrying when the module is destroyed', async () => {
    jest.useFakeTimers();
    (queue.upsertJobScheduler as jest.Mock).mockRejectedValue(
      new Error('redis down'),
    );

    processor.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);

    processor.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(120000);

    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });

  it('resets the backoff once the schedule is installed', async () => {
    jest.useFakeTimers();
    (queue.upsertJobScheduler as jest.Mock)
      .mockRejectedValueOnce(new Error('redis down'))
      .mockResolvedValue(undefined);

    processor.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(5000);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(2);

    // The install succeeded, so the next failure must restart at the 5 s delay
    // instead of continuing the 15 s/30 s/60 s ladder.
    (queue.upsertJobScheduler as jest.Mock).mockRejectedValue(
      new Error('redis down'),
    );
    processor.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(4999);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(3);

    await jest.advanceTimersByTimeAsync(1);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(4);
  });

  it('reconciles every tenant and records the aggregated max lag', async () => {
    (sourceRepository.listTenantIds as jest.Mock).mockResolvedValue([
      't1',
      't2',
    ]);
    (reconcileIndex.execute as jest.Mock)
      .mockResolvedValueOnce({ scanned: 5, repaired: 1, maxLagSeconds: 3 })
      .mockResolvedValueOnce({ scanned: 9, repaired: 2, maxLagSeconds: 7 });

    await processor.process(tickJob);

    expect(sourceRepository.listTenantIds).toHaveBeenCalledTimes(1);
    expect(reconcileIndex.execute).toHaveBeenCalledTimes(2);
    expect(correlationContext.runWithCorrelationId).toHaveBeenCalledTimes(2);
    expect(correlationContext.runWithCorrelationId).toHaveBeenNthCalledWith(
      1,
      undefined,
      expect.any(Function),
    );
    expect(correlationContext.runWithCorrelationId).toHaveBeenNthCalledWith(
      2,
      undefined,
      expect.any(Function),
    );
    expect(reconcileIndex.execute).toHaveBeenNthCalledWith(1, {
      tenantId: 't1',
      limit: 10,
    });
    expect(reconcileIndex.execute).toHaveBeenNthCalledWith(2, {
      tenantId: 't2',
      limit: 10,
    });
    expect(metrics.recordSearchReconcileLag).toHaveBeenCalledWith(7);
    expect(metrics.recordJobProcessed).toHaveBeenCalledTimes(1);
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith(
      QUEUES.SEARCH_RECONCILE,
      'completed',
    );
  });

  it('records a zero lag when no tenant has source documents', async () => {
    (sourceRepository.listTenantIds as jest.Mock).mockResolvedValue([]);

    await processor.process(tickJob);

    expect(reconcileIndex.execute).not.toHaveBeenCalled();
    expect(metrics.recordSearchReconcileLag).toHaveBeenCalledWith(0);
  });

  it('rethrows failures and records them without re-scheduling', async () => {
    (sourceRepository.listTenantIds as jest.Mock).mockRejectedValue(
      new Error('es unavailable'),
    );
    (metrics.categorizeError as jest.Mock).mockReturnValue(
      'connection_refused',
    );

    await expect(processor.process(tickJob)).rejects.toThrow('es unavailable');

    expect(metrics.recordJobFailed).toHaveBeenCalledWith(
      QUEUES.SEARCH_RECONCILE,
      'connection_refused',
    );
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });
});
