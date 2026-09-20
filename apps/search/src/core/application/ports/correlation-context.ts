/**
 * Distributed tracing context (framework-free).
 *
 * A correlation ID is resolved once at the HTTP entrypoint (middleware) and
 * propagated through async boundaries (BullMQ jobs, outbox relay) so logs and
 * job payloads can be correlated across services.
 */
export interface CorrelationContext {
  getCorrelationId(): string | undefined;
  runWithCorrelationId<T>(
    correlationId: string | undefined,
    fn: () => Promise<T>,
  ): Promise<T>;
}

export const CORRELATION_CONTEXT = Symbol('CORRELATION_CONTEXT');