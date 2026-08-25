import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogEntry,
  type AuditLogRepository,
} from '../../core/application/ports/audit-log.repository';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';

@Processor(QUEUES.AUDIT)
export class AuditProcessor extends WorkerHost {
  private readonly logger = new Logger(AuditProcessor.name);

  constructor(
    @Inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLogs: AuditLogRepository,
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
  ) {
    super();
  }

  async process(job: Job<AuditLogEntry>): Promise<void> {
    try {
      await this.auditLogs.record(job.data);
      this.logger.log({
        message: 'Audit log recorded',
        jobId: job.id,
        tenantId: job.data.tenantId,
        action: job.data.action,
        resource: job.data.resource,
      });
      this.metrics.recordJobProcessed(QUEUES.AUDIT, 'completed');
    } catch (error) {
      this.metrics.recordJobFailed(QUEUES.AUDIT, this.metrics.categorizeError(error));
      throw error;
    }
  }
}
