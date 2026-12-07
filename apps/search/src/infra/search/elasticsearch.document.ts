import {
  SearchResourceType,
  type SearchResourceTypeValue,
} from '../../core/domain/search-resource-type';
import { SearchIndexError } from '../../core/errors/search-index.error';

// Shape of a document as stored in Elasticsearch (mirrors the strict root
// mapping). Implements and reads are shared between index/query repositories.
export interface ElasticSource {
  tenantId: string;
  resourceType: string;
  resourceId: string;
  updatedAt: string;
  fields: Record<string, unknown>;
  search_text: string;
}

export function isSearchResourceType(
  value: unknown,
): value is SearchResourceTypeValue {
  return SearchResourceType.isValid(value);
}

export function parseElasticUpdatedAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new SearchIndexError('search document carries an invalid updatedAt');
  }
  return date;
}
