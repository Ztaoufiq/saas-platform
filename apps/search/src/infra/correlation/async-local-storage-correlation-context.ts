import { AsyncLocalStorage } from 'node:async_hooks';
import type { CorrelationContext } from '../../core/application/ports/correlation-context';

/**
 * Ambient correlation ID propagation via AsyncLocalStorage.
 *
 * `runWithCorrelationId(undefined, fn)` runs the callback without a store, so
 * `getCorrelationId()` returns `undefined` — used by the queue worker to
 * intentionally detach tracing when the job carries no correlationId.
 */
export class AsyncLocalStorageCorrelationContext implements CorrelationContext {
  private readonly storage = new AsyncLocalStorage<string | undefined>();

  getCorrelationId(): string | undefined {
    return this.storage.getStore();
  }

  runWithCorrelationId<T>(
    correlationId: string | undefined,
    fn: () => Promise<T>,
  ): Promise<T> {
    return this.storage.run(correlationId, fn);
  }
}