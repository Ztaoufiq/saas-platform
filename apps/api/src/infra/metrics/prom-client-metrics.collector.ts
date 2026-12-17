import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Gauge, Registry } from 'prom-client';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import {
  isCloudWatchEmfEnabled,
  resolveCloudWatchMetricsNamespace,
  serializeEmfLog,
} from './cloudwatch-emf';

@Injectable()
export class PromClientMetricsCollector
  implements MetricsCollector, OnModuleInit
{
  private readonly logger = new Logger(PromClientMetricsCollector.name);
  private readonly registry: Registry;
  private readonly emfEnabled: boolean;
  private readonly emfNamespace: string;

  readonly bullmqJobsProcessed: Counter<string>;
  readonly bullmqJobsFailed: Counter<string>;
  readonly bullmqQueueDepth: Gauge<string>;

  readonly tenantsTotal: Gauge<string>;
  readonly usersTotal: Gauge<string>;
  readonly projectsTotal: Gauge<string>;

  readonly emailsSent: Counter<string>;
  readonly emailsFailed: Counter<string>;

  constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });
    this.emfEnabled = isCloudWatchEmfEnabled(process.env);
    this.emfNamespace = resolveCloudWatchMetricsNamespace(process.env);

    this.bullmqJobsProcessed = new Counter({
      name: 'app_bullmq_jobs_processed_total',
      help: 'Total number of BullMQ jobs processed',
      labelNames: ['queue', 'status'],
      registers: [this.registry],
    });

    this.bullmqJobsFailed = new Counter({
      name: 'app_bullmq_jobs_failed_total',
      help: 'Total number of failed BullMQ jobs',
      labelNames: ['queue', 'error'],
      registers: [this.registry],
    });

    this.bullmqQueueDepth = new Gauge({
      name: 'app_bullmq_queue_depth',
      help: 'Current depth of BullMQ queue (waiting + active + delayed)',
      labelNames: ['queue'],
      registers: [this.registry],
    });

    this.tenantsTotal = new Gauge({
      name: 'app_tenants_total',
      help: 'Total number of tenants',
      registers: [this.registry],
    });

    this.usersTotal = new Gauge({
      name: 'app_users_total',
      help: 'Total number of users',
      registers: [this.registry],
    });

    this.projectsTotal = new Gauge({
      name: 'app_projects_total',
      help: 'Total number of projects',
      registers: [this.registry],
    });

    this.emailsSent = new Counter({
      name: 'app_emails_sent_total',
      help: 'Total number of emails sent',
      registers: [this.registry],
    });

    this.emailsFailed = new Counter({
      name: 'app_emails_failed_total',
      help: 'Total number of failed email attempts',
      labelNames: ['error'],
      registers: [this.registry],
    });
  }

  onModuleInit() {
    this.logger.log('MetricsCollector initialized');
    if (this.emfEnabled) {
      this.logger.log(
        `CloudWatch EMF dual-emit enabled (namespace=${this.emfNamespace})`,
      );
    }
  }

  recordJobProcessed(queue: string, status: string = 'completed'): void {
    this.bullmqJobsProcessed.inc({ queue, status });
  }

  recordJobFailed(queue: string, errorCategory: string = 'unknown'): void {
    this.bullmqJobsFailed.inc({ queue, error: errorCategory });
    this.emitEmf({
      metricName: 'app_bullmq_jobs_failed_total',
      value: 1,
      unit: 'Count',
      dimensions: { Queue: queue, Error: errorCategory },
    });
  }

  updateQueueDepth(queueName: string, depth: number): void {
    this.bullmqQueueDepth.set({ queue: queueName }, depth);
    this.emitEmf({
      metricName: 'app_bullmq_queue_depth',
      value: depth,
      unit: 'Count',
      dimensions: { Queue: queueName },
    });
  }

  private emitEmf(input: {
    metricName: string;
    value: number;
    unit: 'Count' | 'None';
    dimensions: Record<string, string>;
  }): void {
    if (!this.emfEnabled) {
      return;
    }

    try {
      const line = serializeEmfLog({
        namespace: this.emfNamespace,
        metricName: input.metricName,
        value: input.value,
        unit: input.unit,
        dimensions: input.dimensions,
      });
      // Structured log line: CloudWatch Logs agent can ingest EMF from stdout.
      console.log(line);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`CloudWatch EMF emit skipped: ${msg}`);
    }
  }

  updateBusinessMetrics(
    tenants: number,
    users: number,
    projects: number,
  ): void {
    this.tenantsTotal.set(tenants);
    this.usersTotal.set(users);
    this.projectsTotal.set(projects);
  }

  recordEmailSent(): void {
    this.emailsSent.inc();
  }

  recordEmailFailed(errorCategory: string = 'unknown'): void {
    this.emailsFailed.inc({ error: errorCategory });
  }

  categorizeError(error: unknown): string {
    const msg = (error as Error)?.message?.toLowerCase() ?? '';
    if (msg.includes('timeout')) return 'timeout';
    if (msg.includes('connection') || msg.includes('refused')) return 'connection_refused';
    if (msg.includes('smtp')) return 'smtp_error';
    if (msg.includes('econnreset')) return 'connection_reset';
    return 'unknown';
  }

  async getMetricsText(): Promise<string> {
    return this.registry.metrics();
  }

  getRegistry(): Registry {
    return this.registry;
  }
}
