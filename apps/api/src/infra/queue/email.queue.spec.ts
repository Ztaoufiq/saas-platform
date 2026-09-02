import type { Queue } from 'bullmq';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { BullMqEmailQueue } from './email.queue';

describe('BullMqEmailQueue', () => {
  const queue = { add: jest.fn() } as unknown as Queue;
  const context = new AsyncLocalStorageCorrelationContext();
  const emailQueue = new BullMqEmailQueue(queue, context);

  const message = {
    to: 'member@acme.test',
    subject: 'Invitation',
    text: 'Welcome!',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('enqueues the message without correlationId when no context is active', async () => {
    (queue.add as jest.Mock).mockResolvedValue(undefined);

    await emailQueue.enqueue(message);

    expect(queue.add).toHaveBeenCalledWith(
      'send-email',
      { ...message },
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
  });

  it('attaches the correlationId to the job data when the context is active', async () => {
    (queue.add as jest.Mock).mockResolvedValue(undefined);

    await context.runWithCorrelationId('corr-email', async () => {
      await emailQueue.enqueue(message);
    });

    expect(queue.add).toHaveBeenCalledWith(
      'send-email',
      {
        ...message,
        correlationId: 'corr-email',
      },
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
  });
});