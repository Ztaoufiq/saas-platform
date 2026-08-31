import { AsyncLocalStorage } from 'node:async_hooks';
import type { EntityManager } from 'typeorm';

/**
 * Ambient EntityManager propagation via AsyncLocalStorage.
 *
 * When `TypeOrmTransactionManager.runInTransaction` executes a callback, it
 * sets the transaction's `EntityManager` as the current store. Any repository
 * that participates in the transaction calls `getActiveManager()` to resolve
 * the manager to use, so the entity write and the outbox write share the same
 * QueryRunner/transaction without changing the port signatures.
 */
export class TransactionContextStorage {
  private readonly storage = new AsyncLocalStorage<EntityManager>();

  runWithManager<T>(manager: EntityManager, fn: () => Promise<T>): Promise<T> {
    return this.storage.run(manager, fn);
  }

  getActiveManager(): EntityManager | undefined {
    return this.storage.getStore();
  }
}
