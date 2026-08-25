export interface MetricsCollector {
  recordJobProcessed(queue: string, status?: string): void;
  recordJobFailed(queue: string, errorCategory?: string): void;
  updateQueueDepth(queueName: string, depth: number): void;
  updateBusinessMetrics(tenants: number, users: number, projects: number): void;
  recordEmailSent(): void;
  recordEmailFailed(errorCategory?: string): void;
  categorizeError(error: unknown): string;
  getMetricsText(): Promise<string>;
}

export const METRICS_COLLECTOR = 'METRICS_COLLECTOR';
