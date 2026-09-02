import type { Queue } from 'bullmq';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { BullMqAuditGateway } from './audit.gateway';

describe('BullMqAuditGateway', () => {
  const queue = { add: jest.fn() } as unknown as Queue;
  const context = new AsyncLocalStorageCorrelationContext();
  const gateway = new BullMqAuditGateway(queue, context);

  const entry = {
    tenantId: 'tenant-1',
    actorId: 'user-1',
    action: 'CREATE',
    resource: 'project',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('enqueues the entry without correlationId when no context is active', async () => {
    (queue.add as jest.Mock).mockResolvedValue(undefined);

    await gateway.emit(entry);

    expect(queue.add).toHaveBeenCalledWith(
      'audit-log',
      { ...entry },
      { attempts: 3 },
    );
  });

  it('attaches the correlationId to the job data when the context is active', async () => {
    (queue.add as jest.Mock).mockResolvedValue(undefined);

    await context.runWithCorrelationId('corr-audit', async () => {
      await gateway.emit(entry);
    });

    expect(queue.add).toHaveBeenCalledWith(
      'audit-log',
      {
        ...entry,
        correlationId: 'corr-audit',
      },
      { attempts: 3 },
    );
  });
});