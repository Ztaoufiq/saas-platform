import { DomainError } from '../errors/domain-error';
import type { TenantId } from './tenant-id';

const MAX_SEARCH_LIMIT = 100;
const MIN_QUERY_LENGTH = 2;
// Bounds the offset pagination so `from + size` never exceeds the
// Elasticsearch `max_result_window` (default 10 000).
export const MAX_SEARCH_FROM = 9_900;

/**
 * Value object carrying the validated search query invariants.
 * The use case delegates validation to this VO so bounds/trim rules live
 * in the domain and stay consistent across entrypoints.
 */
export class SearchQuery {
  private constructor(
    public readonly tenantId: TenantId,
    public readonly query: string,
    public readonly limit: number,
    public readonly from: number,
  ) {}

  static create(input: {
    tenantId: TenantId;
    query: string;
    limit: number;
    from: number;
  }): SearchQuery {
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

    return new SearchQuery(tenantId, query, input.limit, input.from);
  }
}
