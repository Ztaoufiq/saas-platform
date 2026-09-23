import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Gauge, Registry } from 'prom-client';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';

/**
 * Prometheus implementation of the search MetricsCollector port. Metrics are
 * app-prefixed (`search_*`) so the search worker can be scraped independently
 * of the main API process.
 */
@Injectable()
export class PromClientMetricsCollector
  implements MetricsCollector, OnModuleInit
{
  private readonly logger = new Logger(PromClientMetricsCollector.name);
  private readonly registry: Registry;

  readonly bullmqJobsProcessed: Counter<string>;
  readonly bullmqJobsFailed: Counter<string>;
  readonly bullmqQueueDepth: Gauge<string>;
  readonly searchIndexed: Counter<string>;
  readonly searchReconcileLag: Gauge<string>;

  constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.bullmqJobsProcessed = new Counter({
      name: 'search_bullmq_jobs_processed_total',
      help: 'Total number of BullMQ jobs processed by the search worker',
      labelNames: ['queue', 'status'],
      registers: [this.registry],
    });

    this.bullmqJobsFailed = new Counter({
      name: 'search_bullmq_jobs_failed_total',
      help: 'Total number of failed BullMQ jobs in the search worker',
      labelNames: ['queue', 'error'],
      registers: [this.registry],
    });

    this.bullmqQueueDepth = new Gauge({
      name: 'search_bullmq_queue_depth',
      help: 'Current depth of BullMQ queues consumed by the search worker',
      labelNames: ['queue'],
      registers: [this.registry],
    });

    this.searchIndexed = new Counter({
      name: 'search_indexed_total',
      help: 'Total number of search documents indexed',
      labelNames: ['resource_type'],
      registers: [this.registry],
    });

    this.searchReconcileLag = new Gauge({
      name: 'search_reconcile_lag_seconds',
      help: 'Lag between the source of truth and the index, observed by reconciliation',
      registers: [this.registry],
    });
  }

  onModuleInit(): void {
    this.logger.log('Prometheus metrics collector initialized');
  }

  recordJobProcessed(queue: string, status: string = 'completed'): void {
    this.bullmqJobsProcessed.inc({ queue, status });
  }

  recordJobFailed(queue: string, errorCategory: string = 'unknown'): void {
    this.bullmqJobsFailed.inc({ queue, error: errorCategory });
  }

  updateQueueDepth(queueName: string, depth: number): void {
    this.bullmqQueueDepth.set({ queue: queueName }, depth);
  }

  incSearchIndexed(resourceType: string): void {
    this.searchIndexed.inc({ resource_type: resourceType });
  }

  recordSearchReconcileLag(seconds: number): void {
    this.searchReconcileLag.set(seconds);
  }

  categorizeError(error: unknown): string {
    const msg = (error as Error)?.message?.toLowerCase() ?? '';
    if (msg.includes('timeout')) return 'timeout';
    if (
      msg.includes('econnrefused') ||
      msg.includes('connection refused') ||
      msg.includes('connection error')
    ) {
      return 'connection_refused';
    }
    if (msg.includes('not found') || msg.includes('404')) return 'not_found';
    return 'unknown';
  }

  async getMetricsText(): Promise<string> {
    return this.registry.metrics();
  }

  getRegistry(): Registry {
    return this.registry;
  }
}