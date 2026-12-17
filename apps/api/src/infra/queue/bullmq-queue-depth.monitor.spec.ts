import { BullMqQueueDepthMonitor } from './bullmq-queue-depth.monitor';

function makeQueue(counts: { waiting?: number; active?: number; delayed?: number }) {
  return {
    getJobCounts: jest.fn().mockResolvedValue(counts),
  };
}

describe('BullMqQueueDepthMonitor', () => {
  const metrics = {
    updateQueueDepth: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('samples queue depth (waiting+active+delayed) and reports per queue', async () => {
    const audit = makeQueue({ waiting: 2, active: 1, delayed: 3 });
    const email = makeQueue({ waiting: 0, active: 0, delayed: 0 });
    const events = makeQueue({ waiting: 5 });
    const n8n = makeQueue({ active: 4 });
    const search = makeQueue({ delayed: 7 });
    const outbox = makeQueue({ waiting: 1, active: 2, delayed: 3 });

    const monitor = new BullMqQueueDepthMonitor(
      audit as never,
      email as never,
      events as never,
      n8n as never,
      search as never,
      outbox as never,
      metrics as never,
    );

    monitor.onModuleInit();
    await Promise.resolve();
    await Promise.resolve();

    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('audit', 6);
    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('email', 0);
    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('events', 5);
    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('n8n', 4);
    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('search', 7);
    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('outbox', 6);

    monitor.onModuleDestroy();
  });

  it('swallows sampling errors (best-effort) and keeps other queues', async () => {
    const audit = {
      getJobCounts: jest.fn().mockRejectedValue(new Error('redis down')),
    };
    const ok = makeQueue({ waiting: 2, active: 0, delayed: 1 });
    const monitor = new BullMqQueueDepthMonitor(
      audit as never,
      ok as never,
      ok as never,
      ok as never,
      ok as never,
      ok as never,
      metrics as never,
    );

    await expect((monitor as unknown as { sampleOnce: () => Promise<void> }).sampleOnce()).resolves.toBeUndefined();
    expect(metrics.updateQueueDepth).toHaveBeenCalledWith('email', 3);
  });
});
