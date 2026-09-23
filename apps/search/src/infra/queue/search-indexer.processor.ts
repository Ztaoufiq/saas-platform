import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import type { IndexEventUseCase } from '../../core/application/use-cases/index-event.use-case';
import type { SearchIndexedEvent } from '../../core/domain/search-indexed-event';
import { INDEXABLE_EVENT_TYPES } from '../extract/indexable-event-types';

/**
 * Search queue consumer: seeds the correlation context, skips non-indexable
 * event types without failing them, and delegates the dedup + enrich + upsert
 * pipeline to the IndexEventUseCase. Failures are recorded and re-thrown so
 * BullMQ retries the job (dead-letter at maxAttempts).
 */
@Processor(QUEUES.SEARCH)
export class SearchIndexerProcessor extends WorkerHost {
  private readonly logger = new Logger(SearchIndexerProcessor.name);

  constructor(
    private readonly indexEvent: IndexEventUseCase,
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {
    super();
  }

  async process(job: Job<SearchIndexedEvent>): Promise<void> {
    const correlationId = job.data?.correlationId;
    const execute = async (): Promise<void> => {
      try {
        const { type, tenantId, occurredAt } = job.data ?? {};
        if (typeof type !== 'string' || type.length === 0) {
          // A corrupted job (missing type) must NOT be acked silently: fail it
          // so BullMQ retries then dead-letters (poisoned-queue detection).
          throw new Error(
            `Search index job malformed: missing event type (job ${job.id ?? 'unknown'})`,
          );
        }

        this.logger.log({
          message: 'Search index job received',
          jobId: job.id,
          type,
          tenantId,
          occurredAt,
          correlationId: correlationId ?? undefined,
        });

        if (!INDEXABLE_EVENT_TYPES.has(type)) {
          this.logger.log({
            message: 'Skipping non-indexable event',
            jobId: job.id,
            type,
            tenantId,
          });
          this.metrics.recordJobProcessed(QUEUES.SEARCH, 'skipped_non_indexable');
          return;
        }

        const result = await this.indexEvent.execute(job.data);
        if (result === 'duplicate') {
          this.metrics.recordJobProcessed(QUEUES.SEARCH, 'duplicate');
        }

        this.logger.log({
          message: 'Search index job processed',
          jobId: job.id,
          type,
          tenantId,
          result,
        });
      } catch (error) {
        this.metrics.recordJobFailed(
          QUEUES.SEARCH,
          this.metrics.categorizeError(error),
        );
        throw error;
      }
    };

    return correlationId
      ? this.correlationContext.runWithCorrelationId(correlationId, execute)
      : execute();
  }
}