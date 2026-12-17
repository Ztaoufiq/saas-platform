import {
  buildEmfLog,
  DEFAULT_CLOUDWATCH_METRICS_NAMESPACE,
  isCloudWatchEmfEnabled,
  resolveCloudWatchMetricsNamespace,
  serializeEmfLog,
} from './cloudwatch-emf';

describe('cloudwatch-emf', () => {
  describe('buildEmfLog', () => {
    it('builds a valid EMF document with dimensions and default unit', () => {
      const doc = buildEmfLog({
        namespace: 'saas-platform',
        metricName: 'app_bullmq_queue_depth',
        value: 42,
        dimensions: { Queue: 'email' },
        timestamp: 1_700_000_000_000,
      });

      expect(doc._aws.Timestamp).toBe(1_700_000_000_000);
      expect(doc._aws.CloudWatchMetrics).toEqual([
        {
          Namespace: 'saas-platform',
          Dimensions: [['Queue']],
          Metrics: [{ Name: 'app_bullmq_queue_depth', Unit: 'None' }],
        },
      ]);
      expect(doc['app_bullmq_queue_depth']).toBe(42);
      expect(doc['Queue']).toBe('email');
    });

    it('supports Count unit and multiple dimensions (sorted keys)', () => {
      const doc = buildEmfLog({
        namespace: 'saas-platform',
        metricName: 'app_bullmq_jobs_failed_total',
        value: 1,
        unit: 'Count',
        dimensions: { Queue: 'audit', Error: 'timeout' },
        timestamp: 123,
      });

      const metricGroup = doc._aws.CloudWatchMetrics[0];
      if (!metricGroup) {
        throw new Error('expected metric group');
      }

      expect(metricGroup.Dimensions).toEqual([['Error', 'Queue']]);
      expect(metricGroup.Metrics[0]).toEqual({
        Name: 'app_bullmq_jobs_failed_total',
        Unit: 'Count',
      });
      expect(doc['Error']).toBe('timeout');
      expect(doc['Queue']).toBe('audit');
    });

    it('omits dimensions when none provided', () => {
      const doc = buildEmfLog({
        namespace: 'ns',
        metricName: 'm',
        value: 0,
        timestamp: 1,
      });

      const metricGroup = doc._aws.CloudWatchMetrics[0];
      if (!metricGroup) {
        throw new Error('expected metric group');
      }
      expect(metricGroup.Dimensions).toEqual([[]]);
      expect(doc).not.toHaveProperty('Queue');
    });

    it('serializes to JSON', () => {
      const json = serializeEmfLog({
        namespace: 'ns',
        metricName: 'm',
        value: 3,
        timestamp: 1,
      });
      const parsed = JSON.parse(json) as { m: number; _aws: { Timestamp: number } };
      expect(parsed.m).toBe(3);
      expect(parsed._aws.Timestamp).toBe(1);
    });

    it('rejects empty namespace or metric name', () => {
      expect(() =>
        buildEmfLog({ namespace: '  ', metricName: 'm', value: 1 }),
      ).toThrow('namespace must not be empty');
      expect(() =>
        buildEmfLog({ namespace: 'ns', metricName: '', value: 1 }),
      ).toThrow('metricName must not be empty');
    });

    it('rejects non-finite values', () => {
      expect(() =>
        buildEmfLog({ namespace: 'ns', metricName: 'm', value: Number.NaN }),
      ).toThrow('value must be a finite number');
      expect(() =>
        buildEmfLog({ namespace: 'ns', metricName: 'm', value: Number.POSITIVE_INFINITY }),
      ).toThrow('value must be a finite number');
    });

    it('rejects empty dimension name/value', () => {
      expect(() =>
        buildEmfLog({
          namespace: 'ns',
          metricName: 'm',
          value: 1,
          dimensions: { ' ': 'x' },
        }),
      ).toThrow('dimension name must not be empty');
      expect(() =>
        buildEmfLog({
          namespace: 'ns',
          metricName: 'm',
          value: 1,
          dimensions: { Queue: '' },
        }),
      ).toThrow('dimension Queue must not be empty');
    });
  });

  describe('isCloudWatchEmfEnabled', () => {
    it('defaults to false', () => {
      expect(isCloudWatchEmfEnabled({})).toBe(false);
      expect(isCloudWatchEmfEnabled({ CLOUDWATCH_EMF_ENABLED: 'false' })).toBe(false);
      expect(isCloudWatchEmfEnabled({ CLOUDWATCH_EMF_ENABLED: 'nope' })).toBe(false);
    });

    it('enables on true (case-insensitive)', () => {
      expect(isCloudWatchEmfEnabled({ CLOUDWATCH_EMF_ENABLED: 'true' })).toBe(true);
      expect(isCloudWatchEmfEnabled({ CLOUDWATCH_EMF_ENABLED: 'TRUE' })).toBe(true);
      expect(isCloudWatchEmfEnabled({ CLOUDWATCH_EMF_ENABLED: '  TrUe  ' })).toBe(true);
    });
  });

  describe('resolveCloudWatchMetricsNamespace', () => {
    it('defaults to saas-platform', () => {
      expect(resolveCloudWatchMetricsNamespace({})).toBe(
        DEFAULT_CLOUDWATCH_METRICS_NAMESPACE,
      );
      expect(resolveCloudWatchMetricsNamespace({ CLOUDWATCH_METRICS_NAMESPACE: '   ' })).toBe(
        DEFAULT_CLOUDWATCH_METRICS_NAMESPACE,
      );
    });

    it('uses the provided namespace', () => {
      expect(
        resolveCloudWatchMetricsNamespace({ CLOUDWATCH_METRICS_NAMESPACE: 'my-ns' }),
      ).toBe('my-ns');
    });
  });
});
