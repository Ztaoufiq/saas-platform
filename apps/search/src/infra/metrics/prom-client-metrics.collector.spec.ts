import { PromClientMetricsCollector } from './prom-client-metrics.collector';

describe('PromClientMetricsCollector', () => {
  let collector: PromClientMetricsCollector;

  beforeEach(() => {
    collector = new PromClientMetricsCollector();
  });

  it('exposes the metric instances', () => {
    expect(collector.getRegistry()).toBeDefined();
    expect(collector.bullmqJobsProcessed).toBeDefined();
    expect(collector.bullmqJobsFailed).toBeDefined();
    expect(collector.bullmqQueueDepth).toBeDefined();
    expect(collector.searchIndexed).toBeDefined();
    expect(collector.searchReconcileLag).toBeDefined();
  });

  it('records processed jobs per queue and status', async () => {
    collector.recordJobProcessed('search', 'indexed');
    collector.recordJobProcessed('search');

    const text = await collector.getMetricsText();
    expect(text).toContain('search_bullmq_jobs_processed_total');
    expect(text).toContain('queue="search"');
    expect(text).toContain('status="indexed"');
  });

  it('records failed jobs with the error category label', async () => {
    collector.recordJobFailed('search', 'timeout');

    const text = await collector.getMetricsText();
    expect(text).toContain('search_bullmq_jobs_failed_total');
    expect(text).toContain('queue="search"');
    expect(text).toContain('error="timeout"');
  });

  it('increments the indexed counter per resource type', async () => {
    collector.incSearchIndexed('user');
    collector.incSearchIndexed('project');

    const text = await collector.getMetricsText();
    expect(text).toContain('search_indexed_total');
    expect(text).toContain('resource_type="user"');
    expect(text).toContain('resource_type="project"');
  });

  it('sets the reconcile lag gauge', async () => {
    collector.recordSearchReconcileLag(12.5);

    const text = await collector.getMetricsText();
    expect(text).toContain('search_reconcile_lag_seconds');
  });

  it('categorizes known error messages', () => {
    expect(collector.categorizeError(new Error('timeout after 30s'))).toBe(
      'timeout',
    );
    expect(collector.categorizeError(new Error('ECONNREFUSED'))).toBe(
      'connection_refused',
    );
    expect(collector.categorizeError(new Error('source row not found'))).toBe(
      'not_found',
    );
    expect(collector.categorizeError(new Error('boom'))).toBe('unknown');
    expect(collector.categorizeError(undefined)).toBe('unknown');
  });

  it('returns prometheus-compatible text', async () => {
    const text = await collector.getMetricsText();
    expect(typeof text).toBe('string');
    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain('# HELP');
    expect(text).toContain('# TYPE');
    expect(text).toContain('process_cpu_seconds_total');
  });
});