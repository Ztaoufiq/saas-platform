import { AsyncLocalStorageCorrelationContext } from './async-local-storage-correlation-context';

describe('AsyncLocalStorageCorrelationContext', () => {
  const context = new AsyncLocalStorageCorrelationContext();

  const tick = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, 0));

  it('returns undefined outside any run', () => {
    expect(context.getCorrelationId()).toBeUndefined();
  });

  it('propagates the correlationId through async callbacks', async () => {
    await context.runWithCorrelationId('corr-1', async () => {
      expect(context.getCorrelationId()).toBe('corr-1');
      // Still visible after an awaited microtask/timer boundary.
      await tick();
      expect(context.getCorrelationId()).toBe('corr-1');
    });
    expect(context.getCorrelationId()).toBeUndefined();
  });

  it('runs without a store when correlationId is undefined', async () => {
    await context.runWithCorrelationId(undefined, async () => {
      expect(context.getCorrelationId()).toBeUndefined();
    });
  });

  it('isolates concurrent runs', async () => {
    const seen: string[] = [];
    await Promise.all([
      context.runWithCorrelationId('corr-a', async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        seen.push(context.getCorrelationId() ?? 'none');
      }),
      context.runWithCorrelationId('corr-b', async () => {
        await new Promise((resolve) => setTimeout(resolve, 1));
        seen.push(context.getCorrelationId() ?? 'none');
      }),
    ]);
    expect(seen.sort()).toEqual(['corr-a', 'corr-b']);
  });
});