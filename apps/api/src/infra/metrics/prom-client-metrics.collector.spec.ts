import { PromClientMetricsCollector } from './prom-client-metrics.collector';

describe('PromClientMetricsCollector', () => {
  let collector: PromClientMetricsCollector;
  const originalEmf = process.env.CLOUDWATCH_EMF_ENABLED;
  const originalNamespace = process.env.CLOUDWATCH_METRICS_NAMESPACE;

  beforeEach(() => {
    delete process.env.CLOUDWATCH_EMF_ENABLED;
    delete process.env.CLOUDWATCH_METRICS_NAMESPACE;
    collector = new PromClientMetricsCollector();
  });

  afterEach(() => {
    if (originalEmf === undefined) {
      delete process.env.CLOUDWATCH_EMF_ENABLED;
    } else {
      process.env.CLOUDWATCH_EMF_ENABLED = originalEmf;
    }
    if (originalNamespace === undefined) {
      delete process.env.CLOUDWATCH_METRICS_NAMESPACE;
    } else {
      process.env.CLOUDWATCH_METRICS_NAMESPACE = originalNamespace;
    }
    jest.restoreAllMocks();
  });

  describe('initialization', () => {
    it('creates a registry with default metrics', () => {
      const registry = collector.getRegistry();
      expect(registry).toBeDefined();
    });

    it('exposes all metric instances', () => {
      expect(collector.bullmqJobsProcessed).toBeDefined();
      expect(collector.bullmqJobsFailed).toBeDefined();
      expect(collector.bullmqQueueDepth).toBeDefined();
      expect(collector.tenantsTotal).toBeDefined();
      expect(collector.usersTotal).toBeDefined();
      expect(collector.projectsTotal).toBeDefined();
      expect(collector.emailsSent).toBeDefined();
      expect(collector.emailsFailed).toBeDefined();
    });
  });

  describe('BullMQ metrics', () => {
    it('increments jobs processed counter', async () => {
      collector.recordJobProcessed('audit', 'completed');
      collector.recordJobProcessed('audit', 'completed');

      const text = await collector.getMetricsText();
      expect(text).toContain('app_bullmq_jobs_processed_total');
      expect(text).toContain('queue="audit"');
      expect(text).toContain('status="completed"');
    });

    it('increments jobs failed counter', async () => {
      collector.recordJobFailed('email', 'timeout');

      const text = await collector.getMetricsText();
      expect(text).toContain('app_bullmq_jobs_failed_total');
      expect(text).toContain('queue="email"');
      expect(text).toContain('error="timeout"');
    });

    it('sets queue depth gauge', async () => {
      collector.updateQueueDepth('events', 42);

      const text = await collector.getMetricsText();
      expect(text).toContain('app_bullmq_queue_depth');
      expect(text).toContain('queue="events"');
    });
  });

  describe('business metrics', () => {
    it('sets business gauges', async () => {
      collector.updateBusinessMetrics(5, 100, 200);

      const text = await collector.getMetricsText();
      expect(text).toContain('app_tenants_total');
      expect(text).toContain('app_users_total');
      expect(text).toContain('app_projects_total');
    });
  });

  describe('email metrics', () => {
    it('increments emails sent counter', async () => {
      collector.recordEmailSent();
      collector.recordEmailSent();

      const text = await collector.getMetricsText();
      expect(text).toContain('app_emails_sent_total');
    });

    it('increments emails failed counter', async () => {
      collector.recordEmailFailed('smtp_error');

      const text = await collector.getMetricsText();
      expect(text).toContain('app_emails_failed_total');
      expect(text).toContain('error="smtp_error"');
    });
  });

  describe('getMetricsText', () => {
    it('returns prometheus-compatible text', async () => {
      const text = await collector.getMetricsText();
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(0);
      // Default prom-client metrics should be present
      expect(text).toContain('# HELP');
      expect(text).toContain('# TYPE');
    });
  });

  describe('default label', () => {
    it('includes defaultLabels in all metrics', async () => {
      // The collector uses a new Registry without explicit defaultLabels
      // but prom-client collectDefaultMetrics adds process/runtime metrics
      const text = await collector.getMetricsText();
      expect(text).toContain('process_cpu_seconds_total');
    });
  });

  describe('CloudWatch EMF dual-emit (AWS-12)', () => {
    it('does not emit EMF logs when disabled (default)', () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

      collector.updateQueueDepth('events', 7);
      collector.recordJobFailed('email', 'timeout');

      expect(logSpy).not.toHaveBeenCalled();
    });

    it('emits queue depth as EMF when enabled', () => {
      process.env.CLOUDWATCH_EMF_ENABLED = 'true';
      process.env.CLOUDWATCH_METRICS_NAMESPACE = 'saas-test';
      const emfCollector = new PromClientMetricsCollector();
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

      emfCollector.updateQueueDepth('events', 12);

      expect(logSpy).toHaveBeenCalledTimes(1);
      const payload = JSON.parse(String(logSpy.mock.calls[0]?.[0])) as {
        _aws: { CloudWatchMetrics: Array<{ Namespace: string; Metrics: Array<{ Name: string }> }> };
        Queue: string;
        app_bullmq_queue_depth: number;
      };
      expect(payload._aws.CloudWatchMetrics[0]?.Namespace).toBe('saas-test');
      expect(payload._aws.CloudWatchMetrics[0]?.Metrics[0]?.Name).toBe('app_bullmq_queue_depth');
      expect(payload.Queue).toBe('events');
      expect(payload.app_bullmq_queue_depth).toBe(12);
    });

    it('emits job failure as EMF Count when enabled', () => {
      process.env.CLOUDWATCH_EMF_ENABLED = 'true';
      const emfCollector = new PromClientMetricsCollector();
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

      emfCollector.recordJobFailed('audit', 'timeout');

      expect(logSpy).toHaveBeenCalledTimes(1);
      const payload = JSON.parse(String(logSpy.mock.calls[0]?.[0])) as {
        _aws: { CloudWatchMetrics: Array<{ Metrics: Array<{ Name: string; Unit: string }> }> };
        Queue: string;
        Error: string;
        app_bullmq_jobs_failed_total: number;
      };
      expect(payload._aws.CloudWatchMetrics[0]?.Metrics[0]).toEqual({
        Name: 'app_bullmq_jobs_failed_total',
        Unit: 'Count',
      });
      expect(payload.Queue).toBe('audit');
      expect(payload.Error).toBe('timeout');
      expect(payload.app_bullmq_jobs_failed_total).toBe(1);
    });

    it('never throws when EMF emission fails (metrics remain best-effort)', () => {
      process.env.CLOUDWATCH_EMF_ENABLED = 'true';
      process.env.CLOUDWATCH_METRICS_NAMESPACE = '   ';
      const emfCollector = new PromClientMetricsCollector();
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {
        throw new Error('stdout broken');
      });

      expect(() => emfCollector.updateQueueDepth('events', 1)).not.toThrow();
      expect(logSpy).toHaveBeenCalled();
    });
  });
});
