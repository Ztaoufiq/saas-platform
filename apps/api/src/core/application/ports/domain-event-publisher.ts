// Re-exported from the domain layer so existing consumers (use cases, ports)
// keep importing these types from here unchanged.
export {
  DOMAIN_EVENT_TYPES,
  type DomainEvent,
  type DomainEventType,
} from '../../domain/domain-event';

/**
 * Result of a best-effort fan-out. `deliveredQueues` lists the queues that
 * accepted the job; an empty result means the event reached nothing and must
 * be retried.
 */
export interface PublishResult {
  deliveredQueues: string[];
}

export interface DomainEventPublisher {
  publish(event: import('../../domain/domain-event').DomainEvent): Promise<void>;
}

export const DOMAIN_EVENT_PUBLISHER = Symbol('DOMAIN_EVENT_PUBLISHER');