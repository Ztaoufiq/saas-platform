import type { SearchResourceType } from '../../domain/search-document.entity';
import type { TenantId } from '../../domain/tenant-id';
import { DomainError } from '../../errors/domain-error';
import type { SearchQueryRepository } from '../ports/search-query.repository';

const MAX_SEARCH_LIMIT = 100;
const MIN_QUERY_LENGTH = 2;

// Internal keys that must never reach the client, even nested inside fields.
const INTERNAL_FIELD_KEYS: ReadonlySet<string> = new Set(['tenantId', 'updatedAt']);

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

    const result = await this.queryRepository.search({
      tenantId,
      query,
      limit: input.limit,
      from: input.from,
    });

    // Projection: internal fields (tenantId, updatedAt) never reach the
    // client, both at the top level and nested inside the hit fields.
    const items = result.hits.map((hit) => {
      const fields: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(hit.fields)) {
        if (!INTERNAL_FIELD_KEYS.has(key)) {
          fields[key] = value;
        }
      }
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