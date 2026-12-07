import { DomainError } from '../errors/domain-error';
import { SearchResourceType } from './search-resource-type';
import type { TenantId } from './tenant-id';

export { SEARCH_RESOURCE_TYPES, SearchResourceType } from './search-resource-type';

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
    resourceType: string;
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
    const resourceType = SearchResourceType.create(props.resourceType);
    return new SearchDocument(
      props.tenantId,
      resourceType,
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

  /**
   * A source document is newer than the indexed one when the index is missing
   * or its updatedAt is older than the source. Equal timestamps are considered
   * up-to-date (no re-upsert).
   */
  isNewerThan(indexed: SearchDocument | null): boolean {
    if (indexed === null) {
      return true;
    }
    return this.updatedAt.getTime() > indexed.updatedAt.getTime();
  }
}
