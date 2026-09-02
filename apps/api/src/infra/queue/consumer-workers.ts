import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepository,
} from '../../core/application/ports/audit-log.repository';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import {
  EMAIL_SENDER,
  type EmailSender,
} from '../../core/application/ports/email-sender';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import { AuditProcessor } from './audit.processor';
import { DisabledConsumerWorker } from './disabled-consumer-worker';
import { EmailProcessor } from './email.processor';

/**
 * Reads the WORKERS_ENABLED flag (mapped to workers.enabled). Defaults to
 * true so the monolith keeps consuming audit/email queues unless explicitly
 * disabled to let a dedicated worker process take over.
 */
export function resolveWorkersEnabled(config: ConfigService): boolean {
  return config.get<boolean>('workers.enabled', true);
}

/**
 * Conditional AuditProcessor provider: the real WorkerHost is instantiated
 * when workers are enabled, otherwise a DisabledConsumerWorker (never a
 * WorkerHost, so no worker boots).
 */
export const auditConsumerWorkerProvider: Provider = {
  provide: AuditProcessor,
  inject: [AUDIT_LOG_REPOSITORY, METRICS_COLLECTOR, CORRELATION_CONTEXT, ConfigService],
  useFactory: (
    auditLogs: AuditLogRepository,
    metrics: MetricsCollector,
    correlation: CorrelationContext,
    config: ConfigService,
  ) =>
    resolveWorkersEnabled(config)
      ? new AuditProcessor(auditLogs, metrics, correlation)
      : new DisabledConsumerWorker(),
};

/**
 * Conditional EmailProcessor provider: same behavior as the audit one.
 */
export const emailConsumerWorkerProvider: Provider = {
  provide: EmailProcessor,
  inject: [EMAIL_SENDER, METRICS_COLLECTOR, CORRELATION_CONTEXT, ConfigService],
  useFactory: (
    emailSender: EmailSender,
    metrics: MetricsCollector,
    correlation: CorrelationContext,
    config: ConfigService,
  ) =>
    resolveWorkersEnabled(config)
      ? new EmailProcessor(emailSender, metrics, correlation)
      : new DisabledConsumerWorker(),
};

/**
 * The two consuming-worker providers. Used by QueueModule (HTTP monolith).
 */
export function createConsumerWorkerProviders(): Provider[] {
  return [auditConsumerWorkerProvider, emailConsumerWorkerProvider];
}