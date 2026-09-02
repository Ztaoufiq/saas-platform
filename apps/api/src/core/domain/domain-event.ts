import { BILLING_EVENT_TYPES } from '@saas/shared';
import type { TenantId } from './tenant.entity';

export const DOMAIN_EVENT_TYPES = {
  USER_REGISTERED: 'user.registered',
  PROJECT_CREATED: 'project.created',
  ...BILLING_EVENT_TYPES,
} as const;

export type DomainEventType =
  (typeof DOMAIN_EVENT_TYPES)[keyof typeof DOMAIN_EVENT_TYPES];

export interface DomainEvent {
  type: DomainEventType;
  tenantId: TenantId;
  occurredAt: string;
  payload: Record<string, unknown>;
  correlationId?: string;
}
