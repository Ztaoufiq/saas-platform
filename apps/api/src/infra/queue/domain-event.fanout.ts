import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import type {
  DomainEvent,
  PublishResult,
} from '../../core/application/ports/domain-event-publisher';

const JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  removeOnComplete: 100,
};

export interface DomainEventFanout {
  publish(event: DomainEvent): Promise<PublishResult>;
}

// Interfaces are erased at runtime; NestJS DI requires a token to inject by abstraction.
export const DOMAIN_EVENT_FANOUT = Symbol('DOMAIN_EVENT_FANOUT');

/**
 * Outbox-aware fan-out adapter that dispatches a domain event to the
 * `events`, `n8n` and `search` BullMQ queues (best-effort between the
 * queues). It is intentionally decoupled from the `DomainEventPublisher` port:
 * the outbox publisher writes the durable entry first; this fan-out is only
 * invoked by the outbox relay worker after the entry is persisted.
 *
 * `publish` returns a `PublishResult` listing the queues that accepted the
 * job. The relay worker decides success/retry from that result — the adapter
 * does not throw when Redis is down, so the caller can keep the entry PENDING
 * and retry it later instead of losing the event.
 */
@Injectable()
export class BullMqEventFanout implements DomainEventFanout {
  private readonly logger = new Logger(BullMqEventFanout.name);

  constructor(
    @InjectQueue(QUEUES.EVENTS)
    private readonly eventsQueue: Queue,
    @InjectQueue(QUEUES.N8N)
    private readonly n8nQueue: Queue,
    @InjectQueue(QUEUES.SEARCH)
    private readonly searchQueue: Queue,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {}

  async publish(event: DomainEvent): Promise<PublishResult> {
    const correlationId = this.correlationContext.getCorrelationId();
    const eventToPublish = correlationId ? { ...event, correlationId } : event;

    const results = await Promise.allSettled([
      this.eventsQueue.add(event.type, eventToPublish, JOB_OPTIONS),
      this.n8nQueue.add(event.type, eventToPublish, JOB_OPTIONS),
      this.searchQueue.add(event.type, eventToPublish, JOB_OPTIONS),
    ]);

    const queueNames = [QUEUES.EVENTS, QUEUES.N8N, QUEUES.SEARCH] as const;
    const deliveredQueues: string[] = [];

    results.forEach((result, index) => {
      const queueName = queueNames[index] as string;
      if (result.status === 'fulfilled') {
        deliveredQueues.push(queueName);
      } else {
        this.logger.error({
          message: 'Failed to publish domain event to queue',
          queue: queueName,
          eventType: event.type,
          tenantId: event.tenantId,
          reason:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    });

    return { deliveredQueues };
  }
}