import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  DEFAULT_REINDEX_BATCH_SIZE,
  DEFAULT_REINDEX_INTERVAL_MS,
} from '../../config/search-config';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import {
  SEARCH_SOURCE_REPOSITORY,
  type SearchSourceRepository,
} from '../../core/application/ports/search-source.repository';
import { ReconcileIndexUseCase } from '../../core/application/use-cases/reconcile-index.use-case';

const RECONCILE_TICK_JOB = 'reconcile-tick';
const RECONCILE_SCHEDULER_ID = 'search-reconcile';
const SCHEDULE_RETRY_BASE_MS = 5_000;
const SCHEDULE_MAX_RETRY_DELAY_MS = 60_000;

/**
 * Periodic index reconciliation scheduler.
 *
 * The tick is driven by a BullMQ job scheduler registered under a FIXED id on
 * the dedicated `search.reconcile` queue, so the schedule lives in Redis: every
 * replica and every restart upserts the same single schedule instead of adding
 * one more self-rescheduling chain, and the cadence resumes on its own after a
 * process crash or a Redis outage. For each tick the processor lists every
 * tenant with source documents and runs the `ReconcileIndexUseCase` per tenant,
 * re-upserting the index entries that are missing or stale — covering the
 * best-effort fan-out gap where a search event was never delivered while the
 * outbox entry was already marked PROCESSED.
 *
 * The observed maximum lag across the tick feeds the
 * `search_reconcile_lag_seconds` gauge (recorded once per tick with the
 * aggregated max).
 */
@Processor(QUEUES.SEARCH_RECONCILE)
export class SearchReconcileProcessor
  extends WorkerHost
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SearchReconcileProcessor.name);
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private scheduleRetryAttempt = 0;
  private scheduleRetryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    @InjectQueue(QUEUES.SEARCH_RECONCILE)
    private readonly queue: Queue,
    @Inject(SEARCH_SOURCE_REPOSITORY)
    private readonly sourceRepository: SearchSourceRepository,
    private readonly reconcileIndex: ReconcileIndexUseCase,
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
    config: ConfigService,
  ) {
    super();
    this.intervalMs = Number(
      config.get<number>(
        'SEARCH_REINDEX_INTERVAL_MS',
        DEFAULT_REINDEX_INTERVAL_MS,
      ),
    );
    this.batchSize = Number(
      config.get<number>(
        'SEARCH_REINDEX_BATCH_SIZE',
        DEFAULT_REINDEX_BATCH_SIZE,
      ),
    );
  }

  onModuleInit(): void {
    // Deliberately not awaited: BullMQ waits for its Redis client internally,
    // so an unavailable Redis must neither delay the HTTP bootstrap nor leave
    // the schedule uninstalled. Transient failures are retried with backoff.
    void this.installSchedule();
  }

  onModuleDestroy(): void {
    this.cancelScheduleRetry();
  }

  async process(job: Job): Promise<void> {
    try {
      const tenantIds = await this.sourceRepository.listTenantIds();
      let maxLagSeconds = 0;

      for (const tenantId of tenantIds) {
        const result = await this.correlationContext.runWithCorrelationId(
          undefined,
          async () =>
            this.reconcileIndex.execute({
              tenantId,
              limit: this.batchSize,
            }),
        );
        if (result.maxLagSeconds > maxLagSeconds) {
          maxLagSeconds = result.maxLagSeconds;
        }
        this.logger.log({
          message: 'Search reconcile tenant completed',
          jobId: job.id,
          tenantId,
          scanned: result.scanned,
          repaired: result.repaired,
        });
      }

      this.metrics.recordSearchReconcileLag(maxLagSeconds);
      this.metrics.recordJobProcessed(QUEUES.SEARCH_RECONCILE, 'completed');
    } catch (error) {
      this.metrics.recordJobFailed(
        QUEUES.SEARCH_RECONCILE,
        this.metrics.categorizeError(error),
      );
      throw error;
    }
  }

  private async installSchedule(): Promise<void> {
    try {
      await this.queue.upsertJobScheduler(
        RECONCILE_SCHEDULER_ID,
        { every: this.intervalMs },
        {
          name: RECONCILE_TICK_JOB,
          opts: { removeOnComplete: true, removeOnFail: true },
        },
      );
      this.scheduleRetryAttempt = 0;
      this.logger.log({
        message: 'Search reconcile schedule installed',
        schedulerId: RECONCILE_SCHEDULER_ID,
        everyMs: this.intervalMs,
      });
    } catch (error) {
      this.scheduleRetryAttempt += 1;
      this.logger.error({
        message: 'Failed to install the search reconcile schedule',
        schedulerId: RECONCILE_SCHEDULER_ID,
        attempt: this.scheduleRetryAttempt,
        reason: error instanceof Error ? error.message : String(error),
      });
      this.scheduleRetry(this.scheduleRetryAttempt);
    }
  }

  private scheduleRetry(attempt: number): void {
    const delayMs = Math.min(
      SCHEDULE_RETRY_BASE_MS * 2 ** (attempt - 1),
      SCHEDULE_MAX_RETRY_DELAY_MS,
    );
    this.scheduleRetryTimer = setTimeout(() => {
      this.scheduleRetryTimer = undefined;
      void this.installSchedule();
    }, delayMs);
    this.scheduleRetryTimer.unref();
  }

  private cancelScheduleRetry(): void {
    if (this.scheduleRetryTimer) {
      clearTimeout(this.scheduleRetryTimer);
      this.scheduleRetryTimer = undefined;
    }
  }
}
