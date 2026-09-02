import { Logger } from '@nestjs/common';
import type { OutboxRepository } from '../../core/application/ports/outbox.repository';
import { OutboxStatus } from '../../core/domain/outbox-entry.entity';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { OutboxPublisher } from './outbox-publisher';

describe('OutboxPublisher', () => {
  const outboxRepository: OutboxRepository = {
    save: jest.fn(),
    findPending: jest.fn(),
    markProcessed: jest.fn(),
    markRetry: jest.fn(),
  };
  const context = new AsyncLocalStorageCorrelationContext();

  const publisher = new OutboxPublisher(outboxRepository, context);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('persists a single PENDING OutboxEntry for a published event', async () => {
    (outboxRepository.save as jest.Mock).mockResolvedValue(undefined);

    await publisher.publish({
      type: 'user.registered',
      tenantId: 'tenant-1',
      occurredAt: '2026-08-26T10:00:00.000Z',
      payload: { userId: 'user-1', email: 'john@acme.test' },
    });

    expect(outboxRepository.save).toHaveBeenCalledTimes(1);
    const entries = (outboxRepository.save as jest.Mock).mock
      .calls[0]?.[0] as Array<{
      id: string;
      tenantId: string;
      type: string;
      payload: Record<string, unknown>;
      status: OutboxStatus;
      occurredAt: Date;
    }>;
    expect(entries).toHaveLength(1);
    const entry = entries[0];
    expect(entry?.tenantId).toBe('tenant-1');
    expect(entry?.type).toBe('user.registered');
    expect(entry?.payload).toEqual({
      userId: 'user-1',
      email: 'john@acme.test',
    });
    expect(entry?.status).toBe(OutboxStatus.Pending);
    expect(entry?.occurredAt.toISOString()).toBe('2026-08-26T10:00:00.000Z');
    expect(entry?.id).toEqual(expect.any(String));
  });

  it('does not enqueue anywhere on Redis (durability-first)', async () => {
    (outboxRepository.save as jest.Mock).mockResolvedValue(undefined);
    await publisher.publish({
      type: 'project.created',
      tenantId: 'tenant-9',
      occurredAt: new Date().toISOString(),
      payload: { projectId: 'p-1' },
    });
    expect(outboxRepository.save).toHaveBeenCalledTimes(1);
  });

  it('logs the appended entry', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    (outboxRepository.save as jest.Mock).mockResolvedValue(undefined);
    await publisher.publish({
      type: 'invoice.paid',
      tenantId: 'tenant-2',
      occurredAt: '2026-08-27T10:00:00.000Z',
      payload: { invoiceId: 'inv-1' },
    });
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Domain event appended to outbox',
        type: 'invoice.paid',
        tenantId: 'tenant-2',
      }),
    );
    loggerSpy.mockRestore();
  });

  it('skips events with empty payload and logs a warning', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    await publisher.publish({
      type: 'user.registered',
      tenantId: 'tenant-3',
      occurredAt: new Date().toISOString(),
      payload: {},
    });
    expect(outboxRepository.save).not.toHaveBeenCalled();
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Outbox publisher skipping event with empty or invalid payload',
        tenantId: 'tenant-3',
        type: 'user.registered',
      }),
    );
    loggerSpy.mockRestore();
  });

  it('persists the correlationId from the active context on the entry', async () => {
    (outboxRepository.save as jest.Mock).mockResolvedValue(undefined);

    await context.runWithCorrelationId('corr-outbox', () =>
      publisher.publish({
        type: 'user.registered',
        tenantId: 'tenant-4',
        occurredAt: '2026-08-28T10:00:00.000Z',
        payload: { userId: 'user-4' },
      }),
    );

    const entries = (outboxRepository.save as jest.Mock).mock
      .calls[0]?.[0] as Array<{ correlationId: string | null }>;
    expect(entries[0]?.correlationId).toBe('corr-outbox');
  });

  it('stores null correlationId when no context is active', async () => {
    (outboxRepository.save as jest.Mock).mockResolvedValue(undefined);

    await publisher.publish({
      type: 'user.registered',
      tenantId: 'tenant-5',
      occurredAt: '2026-08-28T10:00:00.000Z',
      payload: { userId: 'user-5' },
    });

    const entries = (outboxRepository.save as jest.Mock).mock
      .calls[0]?.[0] as Array<{ correlationId: string | null }>;
    expect(entries[0]?.correlationId).toBeNull();
  });
});
