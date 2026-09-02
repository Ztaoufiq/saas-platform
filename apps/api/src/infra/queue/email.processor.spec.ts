import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import type { EmailSender } from '../../core/application/ports/email-sender';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { EmailProcessor } from './email.processor';

describe('EmailProcessor', () => {
  const emailSender: EmailSender = { send: jest.fn() };

  const metrics: MetricsCollector = {
    recordJobProcessed: jest.fn(),
    recordJobFailed: jest.fn(),
    updateQueueDepth: jest.fn(),
    updateBusinessMetrics: jest.fn(),
    recordEmailSent: jest.fn(),
    recordEmailFailed: jest.fn(),
    categorizeError: jest.fn().mockReturnValue('smtp_error'),
    getMetricsText: jest.fn(),
  };

  const context = new AsyncLocalStorageCorrelationContext();

  const processor = new EmailProcessor(emailSender, metrics, context);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls the sender and increments success metrics', async () => {
    const data: EmailMessage = {
      to: 'member@acme.test',
      subject: 'Invitation — SaaS Plateforme',
      text: 'Bonjour Member',
    };
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = { data } as Job<EmailMessage>;

    await processor.process(job);

    expect(emailSender.send).toHaveBeenCalledWith(data);
    expect(metrics.recordJobProcessed).toHaveBeenCalledWith('email', 'completed');
    expect(metrics.recordEmailSent).toHaveBeenCalled();
    expect(loggerSpy).toHaveBeenCalled();
    loggerSpy.mockRestore();
  });

  it('increments failure metrics and propagates the error', async () => {
    (emailSender.send as jest.Mock).mockRejectedValue(
      new Error('smtp unavailable'),
    );
    const job = { data: {} as EmailMessage } as Job<EmailMessage>;

    await expect(processor.process(job)).rejects.toThrow('smtp unavailable');
    expect(metrics.categorizeError).toHaveBeenCalled();
    expect(metrics.recordJobFailed).toHaveBeenCalledWith('email', 'smtp_error');
    expect(metrics.recordEmailFailed).toHaveBeenCalledWith('smtp_error');
  });

  it('seeds the correlation context and logs the correlationId from the job data', async () => {
    let capturedCorrelationId: string | undefined;
    (emailSender.send as jest.Mock).mockImplementation(async () => {
      capturedCorrelationId = context.getCorrelationId();
    });
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = {
      data: {
        to: 'member@acme.test',
        subject: 'Invitation',
        text: 'Hello',
        correlationId: 'corr-email-job',
      },
      id: 'job-1',
    } as Job<EmailMessage & { correlationId?: string }>;

    await processor.process(job);

    expect(capturedCorrelationId).toBe('corr-email-job');
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Email sent',
        jobId: 'job-1',
        correlationId: 'corr-email-job',
      }),
    );
    loggerSpy.mockRestore();
  });
});
