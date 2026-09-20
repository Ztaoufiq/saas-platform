import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { BullMqEventFanout } from './domain-event.fanout';

describe('BullMqEventFanout', () => {
  const eventsQueue = { add: jest.fn() } as unknown as Queue;
  const n8nQueue = { add: jest.fn() } as unknown as Queue;
  const searchQueue = { add: jest.fn() } as unknown as Queue;
  const context = new AsyncLocalStorageCorrelationContext();

  const fanout = new BullMqEventFanout(
    eventsQueue,
    n8nQueue,
    searchQueue,
    context,
  );

  const event: DomainEvent = {
    type: 'user.registered',
    tenantId: 'tenant-1',
    occurredAt: '2026-08-26T10:00:00.000Z',
    payload: { userId: 'user-1' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('publishes the same event on the events, n8n and search queues (fan-out)', async () => {
    (eventsQueue.add as jest.Mock).mockResolvedValue(undefined);
    (n8nQueue.add as jest.Mock).mockResolvedValue(undefined);
    (searchQueue.add as jest.Mock).mockResolvedValue(undefined);

    const result = await fanout.publish(event);

    expect(eventsQueue.add).toHaveBeenCalledWith(
      'user.registered',
      event,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(n8nQueue.add).toHaveBeenCalledWith(
      'user.registered',
      event,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(searchQueue.add).toHaveBeenCalledWith(
      'user.registered',
      event,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(result.deliveredQueues).toEqual([
      QUEUES.EVENTS,
      QUEUES.N8N,
      QUEUES.SEARCH,
    ]);
  });

  it('returns the delivered queues when one queue rejects (best-effort)', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    (eventsQueue.add as jest.Mock).mockResolvedValue(undefined);
    (n8nQueue.add as jest.Mock).mockRejectedValue(new Error('Redis down'));
    (searchQueue.add as jest.Mock).mockResolvedValue(undefined);

    const result = await fanout.publish(event);

    expect(result.deliveredQueues).toEqual([QUEUES.EVENTS, QUEUES.SEARCH]);
    expect(result.deliveredQueues).not.toContain(QUEUES.N8N);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to publish domain event to queue',
        queue: QUEUES.N8N,
        eventType: 'user.registered',
      }),
    );
    loggerErrorSpy.mockRestore();
  });

  it('returns an empty deliveredQueues when all queues reject', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    (eventsQueue.add as jest.Mock).mockRejectedValue(new Error('Redis down'));
    (n8nQueue.add as jest.Mock).mockRejectedValue(new Error('Queue missing'));
    (searchQueue.add as jest.Mock).mockRejectedValue(new Error('Queue missing'));

    const result = await fanout.publish(event);

    expect(result.deliveredQueues).toEqual([]);
    expect(loggerErrorSpy).toHaveBeenCalledTimes(3);
    loggerErrorSpy.mockRestore();
  });

  it('attaches the correlationId to the job on all queues when the context is active', async () => {
    (eventsQueue.add as jest.Mock).mockResolvedValue(undefined);
    (n8nQueue.add as jest.Mock).mockResolvedValue(undefined);
    (searchQueue.add as jest.Mock).mockResolvedValue(undefined);

    const result = await context.runWithCorrelationId('corr-fanout', () =>
      fanout.publish(event),
    );

    const expectedEvent = { ...event, correlationId: 'corr-fanout' };
    expect(eventsQueue.add).toHaveBeenCalledWith(
      'user.registered',
      expectedEvent,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(n8nQueue.add).toHaveBeenCalledWith(
      'user.registered',
      expectedEvent,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(searchQueue.add).toHaveBeenCalledWith(
      'user.registered',
      expectedEvent,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(result.deliveredQueues).toEqual([
      QUEUES.EVENTS,
      QUEUES.N8N,
      QUEUES.SEARCH,
    ]);
  });

  it('does not attach correlationId when the context is empty', async () => {
    (eventsQueue.add as jest.Mock).mockResolvedValue(undefined);
    (n8nQueue.add as jest.Mock).mockResolvedValue(undefined);
    (searchQueue.add as jest.Mock).mockResolvedValue(undefined);

    await fanout.publish(event);

    const expectedEvent = { ...event };
    expect(eventsQueue.add).toHaveBeenCalledWith(
      'user.registered',
      expectedEvent,
      expect.anything(),
    );
    expect(n8nQueue.add).toHaveBeenCalledWith(
      'user.registered',
      expectedEvent,
      expect.anything(),
    );
    expect(searchQueue.add).toHaveBeenCalledWith(
      'user.registered',
      expectedEvent,
      expect.anything(),
    );
  });
});
