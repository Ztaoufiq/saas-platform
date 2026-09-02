import { AsyncLocalStorage } from 'node:async_hooks';
import type { CorrelationContext } from '../../core/application/ports/correlation-context';

/**
 * Ambient correlation ID propagation via AsyncLocalStorage.
 *
 * `runWithCorrelationId(undefined, fn)` runs the callback without a store, so
 * `getCorrelationId()` returns `undefined` — used by the outbox relay and the
 * queue workers to intentionally detach tracing.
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