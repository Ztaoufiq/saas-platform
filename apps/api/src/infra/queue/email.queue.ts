import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type {
  EmailMessage,
  EmailQueue,
} from '../../core/application/ports/email-queue';

@Injectable()
export class BullMqEmailQueue implements EmailQueue {
  constructor(
    @InjectQueue(QUEUES.EMAIL)
    private readonly queue: Queue,
  ) {}

  async enqueue(message: EmailMessage): Promise<void> {
    await this.queue.add('send-email', message, {
      attempts: 3,
      removeOnComplete: 100,
    });
  }
}
