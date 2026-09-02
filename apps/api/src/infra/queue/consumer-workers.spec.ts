import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FactoryProvider } from '@nestjs/common';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import { AuditProcessor } from './audit.processor';
import {
  auditConsumerWorkerProvider,
  emailConsumerWorkerProvider,
  createConsumerWorkerProviders,
  resolveWorkersEnabled,
} from './consumer-workers';
import { DisabledConsumerWorker } from './disabled-consumer-worker';
import { EmailProcessor } from './email.processor';

function factoryOf(provider: Provider): FactoryProvider['useFactory'] {
  return (provider as FactoryProvider).useFactory;
}

describe('consumer-workers', () => {
  describe('resolveWorkersEnabled', () => {
    function configWith(value: string | undefined): ConfigService {
      return {
        get: (key: string, defaultValue?: unknown) => {
          if (key === 'workers.enabled') {
            return value === undefined
              ? (defaultValue as boolean)
              : value !== 'false';
          }
          return defaultValue;
        },
      } as ConfigService;
    }

    it('defaults to true when the key is absent', () => {
      expect(resolveWorkersEnabled(configWith(undefined))).toBe(true);
    });

    it('returns true when set to "true"', () => {
      expect(resolveWorkersEnabled(configWith('true'))).toBe(true);
    });

    it('returns false when set to "false"', () => {
      expect(resolveWorkersEnabled(configWith('false'))).toBe(false);
    });

    it('returns true for any non-"false" value', () => {
      expect(resolveWorkersEnabled(configWith('yes'))).toBe(true);
    });
  });

  describe('createConsumerWorkerProviders', () => {
    it('returns exactly two providers', () => {
      expect(createConsumerWorkerProviders()).toHaveLength(2);
    });
  });

  describe('auditConsumerWorkerProvider', () => {
    const mockMetrics: MetricsCollector = {
      recordJobProcessed: jest.fn(),
      recordJobFailed: jest.fn(),
      updateQueueDepth: jest.fn(),
      updateBusinessMetrics: jest.fn(),
      recordEmailSent: jest.fn(),
      recordEmailFailed: jest.fn(),
      categorizeError: jest.fn().mockReturnValue('unknown'),
      getMetricsText: jest.fn(),
    };
    const mockAuditRepo = { record: jest.fn() };
    const mockCorrelation = {
      runWithCorrelationId: jest.fn(),
      getCorrelationId: jest.fn(),
    };

    function configWith(enabled: boolean | undefined): ConfigService {
      return {
        get: (key: string, defaultValue?: unknown) => {
          if (key === 'workers.enabled') {
            return enabled === undefined
              ? (defaultValue as boolean)
              : enabled;
          }
          return defaultValue;
        },
      } as ConfigService;
    }

    it('returns AuditProcessor when enabled is true', () => {
      const factory = factoryOf(auditConsumerWorkerProvider);
      const instance = factory(
        mockAuditRepo,
        mockMetrics,
        mockCorrelation,
        configWith(true),
      );

      expect(instance).toBeInstanceOf(AuditProcessor);
    });

    it('returns AuditProcessor by default (enabled not set)', () => {
      const factory = factoryOf(auditConsumerWorkerProvider);
      const instance = factory(
        mockAuditRepo,
        mockMetrics,
        mockCorrelation,
        configWith(undefined),
      );

      expect(instance).toBeInstanceOf(AuditProcessor);
    });

    it('returns DisabledConsumerWorker when enabled is false', () => {
      const factory = factoryOf(auditConsumerWorkerProvider);
      const instance = factory(
        mockAuditRepo,
        mockMetrics,
        mockCorrelation,
        configWith(false),
      );

      expect(instance).toBeInstanceOf(DisabledConsumerWorker);
      expect(instance).not.toBeInstanceOf(AuditProcessor);
    });
  });

  describe('emailConsumerWorkerProvider', () => {
    const mockMetrics: MetricsCollector = {
      recordJobProcessed: jest.fn(),
      recordJobFailed: jest.fn(),
      updateQueueDepth: jest.fn(),
      updateBusinessMetrics: jest.fn(),
      recordEmailSent: jest.fn(),
      recordEmailFailed: jest.fn(),
      categorizeError: jest.fn().mockReturnValue('smtp_error'),
      getMetricsText: jest.fn(),
    };
    const mockEmailSender = { send: jest.fn() };
    const mockCorrelation = {
      runWithCorrelationId: jest.fn(),
      getCorrelationId: jest.fn(),
    };

    function configWith(enabled: boolean | undefined): ConfigService {
      return {
        get: (key: string, defaultValue?: unknown) => {
          if (key === 'workers.enabled') {
            return enabled === undefined
              ? (defaultValue as boolean)
              : enabled;
          }
          return defaultValue;
        },
      } as ConfigService;
    }

    it('returns EmailProcessor when enabled is true', () => {
      const factory = factoryOf(emailConsumerWorkerProvider);
      const instance = factory(
        mockEmailSender,
        mockMetrics,
        mockCorrelation,
        configWith(true),
      );

      expect(instance).toBeInstanceOf(EmailProcessor);
    });

    it('returns EmailProcessor by default (enabled not set)', () => {
      const factory = factoryOf(emailConsumerWorkerProvider);
      const instance = factory(
        mockEmailSender,
        mockMetrics,
        mockCorrelation,
        configWith(undefined),
      );

      expect(instance).toBeInstanceOf(EmailProcessor);
    });

    it('returns DisabledConsumerWorker when enabled is false', () => {
      const factory = factoryOf(emailConsumerWorkerProvider);
      const instance = factory(
        mockEmailSender,
        mockMetrics,
        mockCorrelation,
        configWith(false),
      );

      expect(instance).toBeInstanceOf(DisabledConsumerWorker);
      expect(instance).not.toBeInstanceOf(EmailProcessor);
    });
  });
});
