import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type {
  DomainEvent,
  DomainEventPublisher,
} from '../../core/application/ports/domain-event-publisher';

const JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  removeOnComplete: 100,
};

@Injectable()
export class BullMqDomainEventPublisher implements DomainEventPublisher {
  private readonly logger = new Logger(BullMqDomainEventPublisher.name);

  constructor(
    @InjectQueue(QUEUES.EVENTS)
    private readonly eventsQueue: Queue,
    @InjectQueue(QUEUES.N8N)
    private readonly n8nQueue: Queue,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    // Fan-out: each consumer (EventsProcessor, N8nWorkflowProcessor) gets its
    // own copy of the event on a dedicated queue. Failing to enqueue on one
    // queue must not prevent the other from receiving the event (best-effort).
    const results = await Promise.allSettled([
      this.eventsQueue.add(event.type, event, JOB_OPTIONS),
      this.n8nQueue.add(event.type, event, JOB_OPTIONS),
    ]);

    const queueNames = [QUEUES.EVENTS, QUEUES.N8N];

    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.error({
          message: 'Failed to publish domain event to queue',
          queue: queueNames[index],
          eventType: event.type,
          tenantId: event.tenantId,
          reason:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    });
  }
}