import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';

@Processor(QUEUES.EVENTS)
export class EventsProcessor extends WorkerHost {
  private readonly logger = new Logger(EventsProcessor.name);

  constructor(
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
  ) {
    super();
  }

  async process(job: Job<DomainEvent>): Promise<void> {
    try {
      const { type, tenantId, occurredAt } = job.data;
      this.logger.log({
        message: 'Domain event processed',
        jobId: job.id,
        type,
        tenantId,
        occurredAt,
      });
      this.metrics.recordJobProcessed(QUEUES.EVENTS, 'completed');
    } catch (error) {
      this.metrics.recordJobFailed(QUEUES.EVENTS, this.metrics.categorizeError(error));
      throw error;
    }
  }
}
