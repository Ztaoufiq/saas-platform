import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type {
  AuditLogEntry,
  AuditLogRepository,
} from '../../core/application/ports/audit-log.repository';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { AuditProcessor } from './audit.processor';

describe('AuditProcessor', () => {
  const auditLogs: AuditLogRepository = {
    record: jest.fn(),
  };

  const metrics: MetricsCollector = {
    recordJobProcessed: jest.fn(),
    recordJobFailed: jest.fn(),
    updateQueueDepth: jest.fn(),
    updateBusinessMetrics: jest.fn(),
    recordEmailSent: jest.fn(),
    recordEmailFailed: jest.fn(),
    categorizeError: jest.fn().mockReturnValue('unknown'),
    getMetricsText: jest.fn(),
  };

  const context = new AsyncLocalStorageCorrelationContext();

  const processor = new AuditProcessor(auditLogs, metrics, context);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('records the audit entry and increments the metrics counter', async () => {
    const data: AuditLogEntry = {
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'tenant',
    };
    (auditLogs.record as jest.Mock).mockResolvedValue({
      id: 'log-1',
      createdAt: new Date(),
    });
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = { data } as Job<AuditLogEntry>;

    await processor.process(job);

    expect(auditLogs.record).toHaveBeenCalledWith(data);
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith('audit', 'completed');
    expect(loggerSpy).toHaveBeenCalled();
    loggerSpy.mockRestore();
  });

  it('increments the failed metrics counter and propagates the error', async () => {
    const data: AuditLogEntry = {
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'tenant',
    };
    (auditLogs.record as jest.Mock).mockRejectedValue(
      new Error('database unavailable'),
    );
    const job = { data } as Job<AuditLogEntry>;

    await expect(processor.process(job)).rejects.toThrow('database unavailable');
    expect(metrics.categorizeError).toHaveBeenCalled();
    expect(metrics.recordJobFailed).toHaveBeenCalledWith('audit', 'unknown');
  });

  it('seeds the correlation context and logs the correlationId from the job data', async () => {
    let capturedCorrelationId: string | undefined;
    (auditLogs.record as jest.Mock).mockImplementation(async () => {
      capturedCorrelationId = context.getCorrelationId();
      return { id: 'log-1', createdAt: new Date() };
    });
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = {
      data: {
        tenantId: 'tenant-1',
        actorId: 'user-1',
        action: 'CREATE',
        resource: 'tenant',
        correlationId: 'corr-job',
      } satisfies AuditLogEntry,
      id: 'job-1',
    } as Job<AuditLogEntry>;

    await processor.process(job);

    expect(capturedCorrelationId).toBe('corr-job');
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Audit log recorded',
        jobId: 'job-1',
        correlationId: 'corr-job',
      }),
    );
    loggerSpy.mockRestore();
  });
});
