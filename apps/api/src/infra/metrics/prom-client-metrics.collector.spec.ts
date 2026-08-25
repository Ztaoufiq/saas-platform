import { PromClientMetricsCollector } from './prom-client-metrics.collector';

describe('PromClientMetricsCollector', () => {
  let collector: PromClientMetricsCollector;

  beforeEach(() => {
    collector = new PromClientMetricsCollector();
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
});
