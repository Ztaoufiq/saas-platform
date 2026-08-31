/**
 * Transaction boundary abstraction (framework-free).
 *
 * A use case can wrap its persistence (business entity + outbox entry) in a
 * single transaction so both writes are atomic: either both are committed
 * together or neither is. The concrete `TransactionContext` is an opaque type
 * defined by the contract — the core layer never depends on the underlying
 * implementation (e.g. TypeORM). The infra adapter decides how to expose the
 * context to the repositories (ambient propagation, explicit injection, ...).
 */
export interface TransactionManager {
  runInTransaction<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T>;
}

/**
 * Opaque transaction handle. The core layer must not assume any shape; the
 * infra implementation owns the concrete representation.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TransactionContext {}

export const TRANSACTION_MANAGER = Symbol('TRANSACTION_MANAGER');
