import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import type { OutboxRepository } from '../../core/application/ports/outbox.repository';
import { OutboxEntry } from '../../core/domain/outbox-entry.entity';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import type { DomainEventFanout } from '../queue/domain-event.fanout';
import { OutboxRelayProcessor } from './outbox-relay.processor';

const MAX_ATTEMPTS = 5;

interface Harness {
  processor: OutboxRelayProcessor;
  findPending: jest.Mock;
  markProcessed: jest.Mock;
  markRetry: jest.Mock;
  fanoutPublish: jest.Mock;
  outboxQueueAdd: jest.Mock;
}

function buildHarness(
  overrides: {
    findPending?: OutboxEntry[];
    fanoutResult?: { deliveredQueues: string[] };
    fanoutThrows?: boolean;
    onFanout?: (correlationId: string | undefined) => void;
  } = {},
): Harness {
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
  const findPending = jest.fn().mockResolvedValue(overrides.findPending ?? []);
  const markProcessed = jest.fn().mockResolvedValue(undefined);
  const markRetry = jest.fn().mockResolvedValue(undefined);
  const outboxRepository: OutboxRepository = {
    save: jest.fn(),
    findPending,
    markProcessed,
    markRetry,
  };
  let fanoutPublish: jest.Mock;
  if (overrides.fanoutThrows) {
    fanoutPublish = jest.fn().mockRejectedValue(new Error('Redis down'));
  } else {
    fanoutPublish = jest.fn().mockImplementation(async () => {
      overrides.onFanout?.(context.getCorrelationId());
      return overrides.fanoutResult ?? { deliveredQueues: ['events', 'n8n'] };
    });
  }
  const fanout: DomainEventFanout = { publish: fanoutPublish };
  const outboxQueueAdd = jest.fn().mockResolvedValue(undefined);
  const outboxQueue = { add: outboxQueueAdd } as unknown as Queue;

  const config = {
    get: jest.fn((key: string, fallback?: unknown) => {
      if (key === 'OUTBOX_BATCH_SIZE') return fallback ?? 50;
      if (key === 'OUTBOX_POLL_INTERVAL_MS') return fallback ?? 5000;
      if (key === 'OUTBOX_MAX_ATTEMPTS') return fallback ?? MAX_ATTEMPTS;
      return fallback;
    }),
  } as unknown as ConfigService;

  const context = new AsyncLocalStorageCorrelationContext();

  const processor = new OutboxRelayProcessor(
    outboxQueue,
    metrics,
    outboxRepository,
    fanout,
    config,
    context,
  );

  return {
    processor,
    findPending,
    markProcessed,
    markRetry,
    fanoutPublish,
    outboxQueueAdd,
  };
}

const entry = OutboxEntry.create({
  id: 'entry-1',
  tenantId: 'tenant-1',
  type: 'user.registered',
  payload: { userId: 'user-1' },
  occurredAt: new Date('2026-08-26T10:00:00.000Z'),
});

const tickJob = { id: 'job-1', data: { tick: 1 } } as Job<{ tick: number }>;

describe('OutboxRelayProcessor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('finds PENDING entries, fan-outs them and marks processed when at least the events queue accepted', async () => {
    const h = buildHarness({
      findPending: [entry],
      fanoutResult: { deliveredQueues: ['events', 'n8n'] },
    });
    await h.processor.process(tickJob);

    expect(h.findPending).toHaveBeenCalledWith(50, MAX_ATTEMPTS);
    expect(h.fanoutPublish).toHaveBeenCalledWith({
      type: 'user.registered',
      tenantId: 'tenant-1',
      occurredAt: '2026-08-26T10:00:00.000Z',
      payload: { userId: 'user-1' },
    });
    expect(h.markProcessed).toHaveBeenCalledWith('entry-1', 'tenant-1');
    expect(h.markRetry).not.toHaveBeenCalled();
    expect(h.outboxQueueAdd).toHaveBeenCalledTimes(1);
  });

  it('calls markRetry (not markFailed) when fanout throws', async () => {
    const h = buildHarness({ findPending: [entry], fanoutThrows: true });
    await h.processor.process(tickJob);

    expect(h.markProcessed).not.toHaveBeenCalled();
    expect(h.markRetry).toHaveBeenCalledWith(
      'entry-1',
      'tenant-1',
      'Redis down',
      MAX_ATTEMPTS,
    );
  });

  it('calls markRetry when no queue accepted the event (deliveredQueues empty)', async () => {
    const h = buildHarness({
      findPending: [entry],
      fanoutResult: { deliveredQueues: [] },
    });
    await h.processor.process(tickJob);

    expect(h.markProcessed).not.toHaveBeenCalled();
    expect(h.markRetry).toHaveBeenCalledWith(
      'entry-1',
      'tenant-1',
      expect.stringContaining('No queue accepted the event'),
      MAX_ATTEMPTS,
    );
  });

  it('marks processed when only the events queue accepted (partial delivery)', async () => {
    const h = buildHarness({
      findPending: [entry],
      fanoutResult: { deliveredQueues: ['events'] },
    });
    await h.processor.process(tickJob);

    expect(h.markProcessed).toHaveBeenCalledWith('entry-1', 'tenant-1');
    expect(h.markRetry).not.toHaveBeenCalled();
  });

  it('does NOT mark processed when only n8n accepted (events is the reference)', async () => {
    const h = buildHarness({
      findPending: [entry],
      fanoutResult: { deliveredQueues: ['n8n'] },
    });
    await h.processor.process(tickJob);

    expect(h.markProcessed).not.toHaveBeenCalled();
    expect(h.markRetry).toHaveBeenCalled();
  });

  it('processes a batch of entries (iteration)', async () => {
    const second = OutboxEntry.create({
      id: 'entry-2',
      tenantId: 'tenant-1',
      type: 'project.created',
      payload: { projectId: 'p-1' },
      occurredAt: new Date('2026-08-26T11:00:00.000Z'),
    });
    const h = buildHarness({ findPending: [entry, second] });
    await h.processor.process(tickJob);

    expect(h.findPending).toHaveBeenCalledTimes(1);
    expect(h.markProcessed).toHaveBeenCalledTimes(2);
    expect(h.markProcessed).toHaveBeenCalledWith('entry-1', 'tenant-1');
    expect(h.markProcessed).toHaveBeenCalledWith('entry-2', 'tenant-1');
  });

  it('reschedules the next tick even when there are no pending entries', async () => {
    const h = buildHarness({ findPending: [] });
    await h.processor.process(tickJob);
    expect(h.outboxQueueAdd).toHaveBeenCalledTimes(1);
    expect(h.fanoutPublish).not.toHaveBeenCalled();
  });

  it('re-seeds the fan-out correlation context from the persisted entry', async () => {
    const correlatedEntry = OutboxEntry.create({
      id: 'entry-corr',
      tenantId: 'tenant-1',
      type: 'user.registered',
      payload: { userId: 'user-1' },
      occurredAt: new Date('2026-08-26T12:00:00.000Z'),
      correlationId: 'corr-from-outbox',
    });
    let fanoutCorrelation: string | undefined;
    const h = buildHarness({
      findPending: [correlatedEntry],
      onFanout: (id) => {
        fanoutCorrelation = id;
      },
    });

    await h.processor.process(tickJob);

    expect(fanoutCorrelation).toBe('corr-from-outbox');
    expect(h.markProcessed).toHaveBeenCalledWith('entry-corr', 'tenant-1');
  });

  it('runs the fan-out without a correlation context when the entry has none', async () => {
    let fanoutCorrelation: string | undefined = 'sentinel';
    const h = buildHarness({
      findPending: [entry],
      onFanout: (id) => {
        fanoutCorrelation = id;
      },
    });

    await h.processor.process(tickJob);

    expect(fanoutCorrelation).toBeUndefined();
  });
});
