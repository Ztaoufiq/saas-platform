import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type {
  DomainEvent,
  DomainEventPublisher,
} from '../../core/application/ports/domain-event-publisher';

@Injectable()
export class BullMqDomainEventPublisher implements DomainEventPublisher {
  constructor(
    @InjectQueue(QUEUES.EVENTS)
    private readonly queue: Queue,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    await this.queue.add(event.type, event, {
      attempts: 3,
      removeOnComplete: 100,
    });
  }
}
