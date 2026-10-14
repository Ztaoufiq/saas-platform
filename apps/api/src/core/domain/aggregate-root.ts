import type { DomainEvent } from './domain-event';

/**
 * Base class for aggregates: behaviour methods record domain events that the
 * application layer flushes (transactional outbox) within the same
 * transaction. Framework-free.
 */
export abstract class AggregateRoot {
  private domainEvents: DomainEvent[] = [];

  protected record(event: DomainEvent): void {
    this.domainEvents.push(event);
  }

  pullDomainEvents(): DomainEvent[] {
    const events = this.domainEvents;
    this.domainEvents = [];
    return events;
  }
}
