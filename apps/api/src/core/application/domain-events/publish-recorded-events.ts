import type { AggregateRoot } from '../../domain/aggregate-root';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';

/**
 * Flushes the domain events recorded on an aggregate to the outbox publisher,
 * preserving order. Framework-free so it can be called from any use case.
 */
export async function publishRecordedEvents(
  aggregate: AggregateRoot,
  publisher: DomainEventPublisher,
): Promise<void> {
  for (const event of aggregate.pullDomainEvents()) {
    await publisher.publish(event);
  }
}
