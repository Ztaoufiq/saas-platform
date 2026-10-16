import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type {
  DomainEvent,
  PublishResult,
} from '../../core/application/ports/domain-event-publisher';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import type { OutboxRepository } from '../../core/application/ports/outbox.repository';
import { OUTBOX_REPOSITORY } from '../../core/application/ports/outbox.repository';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import type { OutboxEntry } from '../../core/domain/outbox-entry.entity';
import type { DomainEventFanout } from '../queue/domain-event.fanout';
import { DOMAIN_EVENT_FANOUT } from '../queue/domain-event.fanout';

const OUTBOX_TICK_JOB = 'outbox-tick';
const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_POLL_INTERVAL_MS = 5000;
// Delivery is considered successful as soon as the canonical `events` queue
// accepted the job (n8n and search are best-effort secondary sinks).
const REFERENCE_QUEUE = QUEUES.EVENTS;
const DEFAULT_MAX_ATTEMPTS = 5;

interface OutboxTickData {
  tick: number;
}

/**
 * Outbox relay worker.
 *
 * It self-reschedules a `tick` job on the `outbox` BullMQ queue and, for each
 * tick, processes a batch of PENDING entries: it fan-outs each entry to the
 * `events`/`n8n`/`search` queues (via BullMqEventFanout) and, only on a real
 * success (>= 1 queue accepted the job), marks it PROCESSED.
 *
 * Retry strategy: if delivery fails (no queue accepted the job), the entry is
 * kept/re-marked PENDING with `attempts + 1` via `markRetry`, so it is replayed
 * on a future tick. Once `attempts >= maxAttempts` the entry is dead-lettered
 * to DEAD_LETTER and excluded from `findPending`. This guarantees at-least-once
 * delivery — an event is never dropped just because Redis was momentarily down.
 *
 * Multi-instance safety (option A): `TypeOrmOutboxRepository.findPending` uses
 * `FOR UPDATE SKIP LOCKED`, so simultaneous claims across pods never select
 * the same row (the second claimer skips locked rows); duplicate fan-out is
 * prevented for concurrent ticks. A later tick may still re-claim a PENDING
 * entry while its processing/fan-out is in flight because the lock is
 * released at the end of the SELECT — at-least-once is preserved, exact-once
 * is not guaranteed. The claim is conditional: `markProcessed` is only
 * invoked after a proven delivery, keeping the row consistent across pods.
 *
 * Design rationale: a self-rescheduling BullMQ queue is used rather than a
 * fixed @Interval because it stays coherent with the existing queue-driven
 * architecture (all workers consume jobs enqueued on a queue) and each tick
 * runs sequentially without overlapping runs.
 */
@Processor(QUEUES.OUTBOX)
export class OutboxRelayProcessor
  extends WorkerHost
  implements OnModuleInit
{
  private readonly logger = new Logger(OutboxRelayProcessor.name);
  private readonly batchSize: number;
  private readonly pollIntervalMs: number;
  private readonly maxAttempts: number;

  constructor(
    @InjectQueue(QUEUES.OUTBOX)
    private readonly outboxQueue: Queue,
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
    @Inject(OUTBOX_REPOSITORY)
    private readonly outboxRepository: OutboxRepository,
    @Inject(DOMAIN_EVENT_FANOUT)
    private readonly fanout: DomainEventFanout,
    config: ConfigService,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {
    super();
    this.batchSize = config.get<number>('OUTBOX_BATCH_SIZE', DEFAULT_BATCH_SIZE);
    this.pollIntervalMs = config.get<number>(
      'OUTBOX_POLL_INTERVAL_MS',
      DEFAULT_POLL_INTERVAL_MS,
    );
    this.maxAttempts = config.get<number>(
      'OUTBOX_MAX_ATTEMPTS',
      DEFAULT_MAX_ATTEMPTS,
    );
  }

  async onModuleInit(): Promise<void> {
    // Kick off the first tick at startup; subsequent ticks are self-rescheduled
    // from within process().
    await this.enqueueNextTick();
  }

  async process(job: Job<OutboxTickData>): Promise<void> {
    try {
      const entries = await this.outboxRepository.findPending(
        this.batchSize,
        this.maxAttempts,
      );

      if (entries.length > 0) {
        this.logger.log({
          message: 'Outbox relay processing batch',
          jobId: job.id,
          tick: job.data.tick,
          entryCount: entries.length,
        });
      }

      for (const entry of entries) {
        await this.relayEntry(entry, job.id ?? '');
      }

      this.metrics.recordJobProcessed(QUEUES.OUTBOX, 'completed');
    } catch (error) {
      this.metrics.recordJobFailed(
        QUEUES.OUTBOX,
        this.metrics.categorizeError(error),
      );
      throw error;
    } finally {
      // Always schedule the next tick, even on catastrophic failure, so the
      // relay keeps running. The delay keeps the loop bounded.
      await this.enqueueNextTick();
    }
  }

  private async relayEntry(entry: OutboxEntry, jobId: string): Promise<void> {
    const event: DomainEvent = {
      type: entry.type,
      tenantId: entry.tenantId,
      occurredAt: entry.occurredAt.toISOString(),
      payload: entry.payload,
    };

    try {
      // Re-seed the correlation context from the persisted entry so the
      // fan-out attaches the original correlation ID to the enqueued jobs.
      const result: PublishResult =
        await this.correlationContext.runWithCorrelationId(
          entry.correlationId ?? undefined,
          async (): Promise<PublishResult> => this.fanout.publish(event),
        );
      if (result.deliveredQueues.includes(REFERENCE_QUEUE)) {
        await this.outboxRepository.markProcessed(entry.id, entry.tenantId);
        this.logger.log({
          message: 'Outbox entry delivered',
          jobId,
          entryId: entry.id,
          type: entry.type,
          tenantId: entry.tenantId,
          correlationId: entry.correlationId ?? undefined,
          deliveredQueues: result.deliveredQueues,
        });
      } else {
        // No queue accepted the event: keep it PENDING and retry on a future tick.
        const reason = `No queue accepted the event (delivered=${JSON.stringify(result.deliveredQueues)})`;
        await this.outboxRepository.markRetry(
          entry.id,
          entry.tenantId,
          reason,
          this.maxAttempts,
        );
        this.logger.warn({
          message: 'Outbox entry not delivered, scheduled for retry',
          jobId,
          entryId: entry.id,
          type: entry.type,
          tenantId: entry.tenantId,
          correlationId: entry.correlationId ?? undefined,
        });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await this.outboxRepository.markRetry(
        entry.id,
        entry.tenantId,
        reason,
        this.maxAttempts,
      );
      this.logger.error({
        message: 'Outbox entry delivery failed',
        jobId,
        entryId: entry.id,
        type: entry.type,
        tenantId: entry.tenantId,
        correlationId: entry.correlationId ?? undefined,
        reason,
      });
    }
  }

  private async enqueueNextTick(): Promise<void> {
    try {
      await this.outboxQueue.add(
        OUTBOX_TICK_JOB,
        { tick: Date.now() } satisfies OutboxTickData,
        {
          delay: this.pollIntervalMs,
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    } catch (error) {
      this.logger.error({
        message: 'Failed to schedule next outbox tick',
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
}