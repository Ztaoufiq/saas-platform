import type { Client } from '@elastic/elasticsearch';
import { SearchIndexError } from '../../core/errors/search-index.error';
import type {
  SearchHit,
  SearchParams,
  SearchQueryRepository,
  SearchResult,
} from '../../core/application/ports/search-query.repository';
import {
  type ElasticSource,
  isSearchResourceType,
  parseElasticUpdatedAt,
} from './elasticsearch.document';

export class ElasticSearchQueryRepository implements SearchQueryRepository {
  constructor(
    private readonly client: Client,
    private readonly index: string,
  ) {}

  async search(params: SearchParams): Promise<SearchResult> {
    if (params.query.trim().length === 0) {
      throw new SearchIndexError('search query must not be empty');
    }

    let response: {
      hits: {
        hits: Array<{ _source?: ElasticSource }>;
        total?: { value: number } | number;
      };
    };
    try {
      response = await this.client.search<ElasticSource>({
        index: this.index,
        query: {
          bool: {
            // Isolation par construction: un hit ne peut jamais sortir du
            // tenant demandé.
            must: [
              { term: { tenantId: params.tenantId } },
              {
                multi_match: {
                  query: params.query,
                  fields: ['search_text^2', 'resourceId'],
                },
              },
            ],
          },
        },
        from: params.from,
        size: params.limit,
        // Exact totals: the default 10_000 cap on `hits.total` would corrupt
        // `nextFrom` bookkeeping for tenants with more matches than that.
        track_total_hits: true,
      });
    } catch (error) {
      throw new SearchIndexError(
        `search query failed: ${error instanceof Error ? error.message : String(error)}`,
        error,
      );
    }

    const hits = response.hits.hits.map((hit) => this.toHit(hit._source));
    return { hits, total: this.totalOf(response.hits.total) };
  }

  private toHit(source: ElasticSource | undefined): SearchHit {
    if (!source) {
      throw new SearchIndexError('search hit is missing its source document');
    }
    // The BullMQ/HTTP channel is not a trusted type boundary: validate the
    // resourceType at runtime before exposing it to the core.
    if (!isSearchResourceType(source.resourceType)) {
      throw new SearchIndexError(
        `search hit carries an unsupported resourceType: ${String(source.resourceType)}`,
      );
    }
    if (!source.tenantId || !source.resourceId) {
      throw new SearchIndexError('search hit is malformed (tenantId/resourceId)');
    }
    return {
      tenantId: source.tenantId,
      resourceType: source.resourceType,
      resourceId: source.resourceId,
      fields: source.fields ?? {},
      updatedAt: parseElasticUpdatedAt(source.updatedAt),
    };
  }

  private totalOf(total: { value: number } | number | undefined): number {
    if (typeof total === 'number') {
      return total;
    }
    return total?.value ?? 0;
  }
}