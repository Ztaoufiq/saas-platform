import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import { Inject } from '@nestjs/common';

const DEFAULT_POLL_INTERVAL_MS = 15_000;

/**
 * Periodically samples BullMQ queue depth and reports it to the metrics
 * collector. This feeds both the Prometheus gauge (`app_bullmq_queue_depth`)
 * and, when enabled, the CloudWatch EMF metric used by AWS-12 alarms.
 *
 * Best-effort by design: a sampling failure is logged and never throws, so
 * observability never impacts queue processing. The monitor does not create
 * or mutate jobs.
 */
@Injectable()
export class BullMqQueueDepthMonitor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BullMqQueueDepthMonitor.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @InjectQueue(QUEUES.AUDIT) private readonly auditQueue: Queue,
    @InjectQueue(QUEUES.EMAIL) private readonly emailQueue: Queue,
    @InjectQueue(QUEUES.EVENTS) private readonly eventsQueue: Queue,
    @InjectQueue(QUEUES.N8N) private readonly n8nQueue: Queue,
    @InjectQueue(QUEUES.SEARCH) private readonly searchQueue: Queue,
    @InjectQueue(QUEUES.OUTBOX) private readonly outboxQueue: Queue,
    @Inject(METRICS_COLLECTOR) private readonly metrics: MetricsCollector,
  ) {}

  onModuleInit(): void {
    void this.sampleOnce();
    this.timer = setInterval(() => {
      void this.sampleOnce();
    }, DEFAULT_POLL_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async sampleOnce(): Promise<void> {
    const queues: Array<{ name: string; queue: Queue }> = [
      { name: QUEUES.AUDIT, queue: this.auditQueue },
      { name: QUEUES.EMAIL, queue: this.emailQueue },
      { name: QUEUES.EVENTS, queue: this.eventsQueue },
      { name: QUEUES.N8N, queue: this.n8nQueue },
      { name: QUEUES.SEARCH, queue: this.searchQueue },
      { name: QUEUES.OUTBOX, queue: this.outboxQueue },
    ];

    await Promise.all(
      queues.map(async ({ name, queue }) => {
        try {
          const counts = await queue.getJobCounts('waiting', 'active', 'delayed');
          const depth =
            (counts.waiting ?? 0) + (counts.active ?? 0) + (counts.delayed ?? 0);
          this.metrics.updateQueueDepth(name, depth);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`Queue depth sampling failed for ${name}: ${message}`);
        }
      }),
    );
  }
}
