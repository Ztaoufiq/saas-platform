import { DomainError } from '../errors/domain-error';
import type { TenantId } from './tenant-id';

export const SEARCH_RESOURCE_TYPES = {
  USER: 'user',
  PROJECT: 'project',
  INVOICE: 'invoice',
  SUBSCRIPTION: 'subscription',
} as const;

export type SearchResourceType =
  (typeof SEARCH_RESOURCE_TYPES)[keyof typeof SEARCH_RESOURCE_TYPES];

export class SearchDocument {
  private constructor(
    public readonly tenantId: TenantId,
    public readonly resourceType: SearchResourceType,
    public readonly resourceId: string,
    public readonly fields: Record<string, unknown>,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    tenantId: TenantId;
    resourceType: SearchResourceType;
    resourceId: string;
    fields: Record<string, unknown>;
    updatedAt?: Date;
  }): SearchDocument {
    if (!props.tenantId || props.tenantId.trim().length === 0) {
      throw new DomainError('tenantId is required', 'SEARCH_DOCUMENT.INVALID_TENANT');
    }
    if (!props.resourceId || props.resourceId.trim().length === 0) {
      throw new DomainError(
        'resourceId is required',
        'SEARCH_DOCUMENT.INVALID_RESOURCE_ID',
      );
    }
    return new SearchDocument(
      props.tenantId,
      props.resourceType,
      props.resourceId,
      props.fields,
      props.updatedAt ?? new Date(),
    );
  }

  // Stable Elasticsearch `_id`: the key derives from the tenantId so a
  // re-index (upsert) always overwrites the same document without ever leaking
  // into another tenant's shard.
  resourceKey(): string {
    return `${this.tenantId}:${this.resourceType}:${this.resourceId}`;
  }
}