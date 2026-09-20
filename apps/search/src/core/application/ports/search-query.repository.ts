import type { SearchResourceType } from '../../domain/search-document.entity';
import type { TenantId } from '../../domain/tenant-id';

export interface SearchHit {
  tenantId: TenantId;
  resourceType: SearchResourceType;
  resourceId: string;
  fields: Record<string, unknown>;
  updatedAt: Date;
}

export interface SearchParams {
  tenantId: TenantId;
  query: string;
  limit: number;
  from: number;
}

export interface SearchResult {
  hits: SearchHit[];
  total: number;
}

export interface SearchQueryRepository {
  search(params: SearchParams): Promise<SearchResult>;
}

export const SEARCH_QUERY_REPOSITORY = Symbol('SEARCH_QUERY_REPOSITORY');