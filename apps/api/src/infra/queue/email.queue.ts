import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type {
  EmailMessage,
  EmailQueue,
} from '../../core/application/ports/email-queue';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';

@Injectable()
export class BullMqEmailQueue implements EmailQueue {
  constructor(
    @InjectQueue(QUEUES.EMAIL)
    private readonly queue: Queue,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {}

  async enqueue(message: EmailMessage): Promise<void> {
    const correlationId = this.correlationContext.getCorrelationId();
    const jobData = correlationId ? { ...message, correlationId } : message;

    await this.queue.add('send-email', jobData, {
      attempts: 3,
      removeOnComplete: 100,
    });
  }
}
