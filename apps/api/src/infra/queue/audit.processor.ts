import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogEntry,
  type AuditLogRepository,
} from '../../core/application/ports/audit-log.repository';

@Processor(QUEUES.AUDIT)
export class AuditProcessor extends WorkerHost {
  private readonly logger = new Logger(AuditProcessor.name);

  constructor(
    @Inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLogs: AuditLogRepository,
  ) {
    super();
  }

  async process(job: Job<AuditLogEntry>): Promise<void> {
    await this.auditLogs.record(job.data);
    this.logger.log({
      message: 'Audit log recorded',
      jobId: job.id,
      tenantId: job.data.tenantId,
      action: job.data.action,
      resource: job.data.resource,
    });
  }
}
