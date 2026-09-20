import type { TenantId } from './tenant-id';

/**
 * Event consumed from the `search` BullMQ queue (produced by the API
 * fan-out). The shape mirrors the API DomainEvent so the payload stays a plain
 * object ready to be enriched and indexed.
 */
export interface SearchIndexedEvent {
  type: string;
  tenantId: TenantId;
  occurredAt: string;
  payload: Record<string, unknown>;
  correlationId?: string;
}