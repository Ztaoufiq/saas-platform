export interface MetricsCollector {
  recordJobProcessed(queue: string, status?: string): void;
  recordJobFailed(queue: string, errorCategory?: string): void;
  updateQueueDepth(queueName: string, depth: number): void;
  incSearchIndexed(resourceType: string): void;
  recordSearchReconcileLag(seconds: number): void;
  categorizeError(error: unknown): string;
  getMetricsText(): Promise<string>;
}

export const METRICS_COLLECTOR = Symbol('METRICS_COLLECTOR');