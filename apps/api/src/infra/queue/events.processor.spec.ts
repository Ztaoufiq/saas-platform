import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { EventsProcessor } from './events.processor';

describe('EventsProcessor', () => {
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

  const processor = new EventsProcessor(metrics, context);

  const event: DomainEvent = {
    type: 'user.registered',
    tenantId: 'tenant-1',
    occurredAt: '2026-08-24T10:00:00.000Z',
    payload: { userId: 'user-1', email: 'john@acme.test', role: 'owner' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('logs the type, tenant, and date of the received event', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = { data: event, id: 'job-1' } as Job<DomainEvent>;

    await processor.process(job);

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Domain event processed',
        type: 'user.registered',
        tenantId: 'tenant-1',
        occurredAt: '2026-08-24T10:00:00.000Z',
        jobId: 'job-1',
      }),
    );
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith('events', 'completed');
    loggerSpy.mockRestore();
  });

  it('never logs the raw event payload', async () => {
    let loggedArg: unknown;
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((arg: unknown) => {
        loggedArg = arg;
      });
    const data: DomainEvent = {
      ...event,
      payload: { userId: 'user-1', passwordHash: 'secret-hash' },
    };
    const job = { data } as Job<DomainEvent>;

    await processor.process(job);

    const loggedStr = JSON.stringify(loggedArg);
    expect(loggedStr).not.toContain('passwordHash');
    expect(loggedStr).not.toContain('secret-hash');
    loggerSpy.mockRestore();
  });

  it('increments failure metrics on error', async () => {
    const failingProcessor = new EventsProcessor(metrics, context);
    const badJob = { data: undefined, id: 'bad' } as unknown as Job<DomainEvent>;

    await expect(failingProcessor.process(badJob)).rejects.toThrow();
    expect(metrics.recordJobFailed).toHaveBeenCalled();
  });

  it('seeds the correlation context and logs the correlationId from the job data', async () => {
    let loggedArg: unknown;
    let correlationContextDuringLog: string | undefined;
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((arg: unknown) => {
        loggedArg = arg;
        correlationContextDuringLog = context.getCorrelationId();
      });

    const job = {
      data: { ...event, correlationId: 'corr-events-job' },
      id: 'job-corr',
    } as Job<DomainEvent>;

    await processor.process(job);

    expect(correlationContextDuringLog).toBe('corr-events-job');
    expect(loggedArg).toEqual(
      expect.objectContaining({
        message: 'Domain event processed',
        correlationId: 'corr-events-job',
      }),
    );
    loggerSpy.mockRestore();
  });
});
