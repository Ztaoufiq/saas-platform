import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';
import { BullMqDomainEventPublisher } from './domain-event.publisher';

describe('BullMqDomainEventPublisher', () => {
  const eventsQueue = { add: jest.fn() } as unknown as Queue;
  const n8nQueue = { add: jest.fn() } as unknown as Queue;

  const publisher = new BullMqDomainEventPublisher(eventsQueue, n8nQueue);

  const event: DomainEvent = {
    type: 'user.registered',
    tenantId: 'tenant-1',
    occurredAt: '2026-08-26T10:00:00.000Z',
    payload: { userId: 'user-1' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('publishes the same event on both the events and n8n queues (fan-out)', async () => {
    (eventsQueue.add as jest.Mock).mockResolvedValue(undefined);
    (n8nQueue.add as jest.Mock).mockResolvedValue(undefined);

    await publisher.publish(event);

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
  });

  it('does not make the publish fail when one queue rejects (best-effort)', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    (eventsQueue.add as jest.Mock).mockRejectedValue(new Error('Redis down'));
    (n8nQueue.add as jest.Mock).mockResolvedValue(undefined);

    await expect(publisher.publish(event)).resolves.toBeUndefined();

    expect(n8nQueue.add).toHaveBeenCalled();
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to publish domain event to queue',
        queue: QUEUES.EVENTS,
        eventType: 'user.registered',
      }),
    );
    loggerErrorSpy.mockRestore();
  });

  it('logs both failures when both queues reject', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    (eventsQueue.add as jest.Mock).mockRejectedValue(new Error('Redis down'));
    (n8nQueue.add as jest.Mock).mockRejectedValue(new Error('Queue missing'));

    await expect(publisher.publish(event)).resolves.toBeUndefined();

    expect(loggerErrorSpy).toHaveBeenCalledTimes(2);
    loggerErrorSpy.mockRestore();
  });
});