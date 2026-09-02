import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type { AuditLogEntry } from '../../core/application/ports/audit-log.repository';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';

@Injectable()
export class BullMqAuditGateway implements AuditGateway {
  constructor(
    @InjectQueue(QUEUES.AUDIT)
    private readonly queue: Queue,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {}

  async emit(entry: AuditLogEntry): Promise<void> {
    const correlationId = this.correlationContext.getCorrelationId();
    const jobData = correlationId ? { ...entry, correlationId } : entry;

    await this.queue.add('audit-log', jobData, { attempts: 3 });
  }
}
