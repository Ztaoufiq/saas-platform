import type {
  SearchDocument,
  SearchResourceType,
} from '../../domain/search-document.entity';
import type { TenantId } from '../../domain/tenant-id';

export interface SearchIndexRepository {
  upsert(document: SearchDocument): Promise<void>;
  byResource(
    tenantId: TenantId,
    resourceType: SearchResourceType,
    resourceId: string,
  ): Promise<SearchDocument | null>;
  delete(
    tenantId: TenantId,
    resourceType: SearchResourceType,
    resourceId: string,
  ): Promise<void>;
  bulkUpsert(documents: SearchDocument[]): Promise<void>;
  countByTenant(tenantId: TenantId): Promise<number>;
}

export const SEARCH_INDEX_REPOSITORY = Symbol('SEARCH_INDEX_REPOSITORY');