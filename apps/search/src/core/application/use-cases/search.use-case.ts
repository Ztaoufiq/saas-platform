import type { SearchResourceType } from '../../domain/search-document.entity';
import type { TenantId } from '../../domain/tenant-id';
import { DomainError } from '../../errors/domain-error';
import type { SearchQueryRepository } from '../ports/search-query.repository';

const MAX_SEARCH_LIMIT = 100;
const MIN_QUERY_LENGTH = 2;
// Bounds the offset pagination so `from + size` never exceeds the
// Elasticsearch `max_result_window` (default 10 000).
export const MAX_SEARCH_FROM = 9_900;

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
    tenantId: TenantId;
    query: string;
    limit: number;
    from: number;
  }): Promise<SearchResult> {
    const tenantId = input.tenantId.trim();
    if (tenantId.length === 0) {
      throw new DomainError('tenantId is required', 'SEARCH.INVALID_TENANT');
    }

    const query = input.query.trim();
    if (query.length < MIN_QUERY_LENGTH) {
      throw new DomainError(
        `query must be at least ${MIN_QUERY_LENGTH} characters`,
        'SEARCH.INVALID_QUERY',
      );
    }

    if (
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > MAX_SEARCH_LIMIT
    ) {
      throw new DomainError(
        `limit must be an integer between 1 and ${MAX_SEARCH_LIMIT}`,
        'SEARCH.INVALID_LIMIT',
      );
    }
    if (!Number.isInteger(input.from) || input.from < 0) {
      throw new DomainError(
        'from must be a non-negative integer',
        'SEARCH.INVALID_FROM',
      );
    }
    if (input.from > MAX_SEARCH_FROM) {
      throw new DomainError(
        `from must not exceed ${MAX_SEARCH_FROM}`,
        'SEARCH.INVALID_FROM',
      );
    }

    const result = await this.queryRepository.search({
      tenantId,
      query,
      limit: input.limit,
      from: input.from,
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

    const reachedEnd = input.from + result.hits.length >= result.total;
    const nextFrom = reachedEnd ? null : input.from + result.hits.length;

    return { items, total: result.total, nextFrom };
  }
}