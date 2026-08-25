import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';

@Processor(QUEUES.EVENTS)
export class EventsProcessor extends WorkerHost {
  private readonly logger = new Logger(EventsProcessor.name);

  async process(job: Job<DomainEvent>): Promise<void> {
    const { type, tenantId, occurredAt } = job.data;
    this.logger.log({
      message: 'Domain event processed',
      jobId: job.id,
      type,
      tenantId,
      occurredAt,
    });
  }
}
