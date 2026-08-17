import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type { AuditLogEntry } from '../../core/application/ports/audit-log.repository';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';

@Injectable()
export class BullMqAuditGateway implements AuditGateway {
  constructor(
    @InjectQueue(QUEUES.AUDIT)
    private readonly queue: Queue,
  ) {}

  async emit(entry: AuditLogEntry): Promise<void> {
    await this.queue.add('audit-log', entry, { attempts: 3 });
  }
}
