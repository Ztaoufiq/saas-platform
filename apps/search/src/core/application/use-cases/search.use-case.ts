import type { SearchResourceType } from '../../domain/search-document.entity';
import { SearchQuery, MAX_SEARCH_FROM } from '../../domain/search-query';
import type { SearchQueryRepository } from '../ports/search-query.repository';

export { MAX_SEARCH_FROM };

// Internal keys that must never reach the client, at any depth.
const INTERNAL_FIELD_KEYS: ReadonlySet<string> = new Set(['tenantId', 'updatedAt']);

function stripInternalKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripInternalKeys);
  }
  if (value !== null && typeof value === 'object') {
    const projected: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      if (!INTERNAL_FIELD_KEYS.has(key)) {
        projected[key] = stripInternalKeys(child);
      }
    }
    return projected;
  }
  return value;
}

export interface SearchResultItem {
  resourceType: SearchResourceType;
  resourceId: string;
  fields: Record<string, unknown>;
}

export interface SearchResult {
  items: SearchResultItem[];
  total: number;
  nextFrom: number | null;
}

export class SearchUseCase {
  constructor(private readonly queryRepository: SearchQueryRepository) {}

  async execute(input: {
    tenantId: string;
    query: string;
    limit: number;
    from: number;
  }): Promise<SearchResult> {
    const searchQuery = SearchQuery.create(input);

    const result = await this.queryRepository.search({
      tenantId: searchQuery.tenantId,
      query: searchQuery.query,
      limit: searchQuery.limit,
      from: searchQuery.from,
    });

    // Projection: internal fields (tenantId, updatedAt) never reach the
    // client, at the top level of the hit and at any nesting depth.
    const items = result.hits.map((hit) => {
      const fields = stripInternalKeys(hit.fields) as Record<string, unknown>;
      return {
        resourceType: hit.resourceType,
        resourceId: hit.resourceId,
        fields,
      };
    });

    const reachedEnd = searchQuery.from + result.hits.length >= result.total;
    const nextFrom = reachedEnd ? null : searchQuery.from + result.hits.length;

    return { items, total: result.total, nextFrom };
  }
}
