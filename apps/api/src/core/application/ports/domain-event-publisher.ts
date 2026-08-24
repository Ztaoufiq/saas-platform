export const DOMAIN_EVENT_TYPES = {
  USER_REGISTERED: 'user.registered',
  PROJECT_CREATED: 'project.created',
} as const;

export type DomainEventType =
  (typeof DOMAIN_EVENT_TYPES)[keyof typeof DOMAIN_EVENT_TYPES];

export interface DomainEvent {
  type: DomainEventType;
  tenantId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
}

export interface DomainEventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

export const DOMAIN_EVENT_PUBLISHER = Symbol('DOMAIN_EVENT_PUBLISHER');
