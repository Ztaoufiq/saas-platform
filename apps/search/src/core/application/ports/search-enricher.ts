import type { SearchDocument } from '../../domain/search-document.entity';
import type { SearchIndexedEvent } from '../../domain/search-indexed-event';

export interface SearchEnricher {
  enrich(event: SearchIndexedEvent): Promise<SearchDocument>;
}

export const SEARCH_ENRICHER = Symbol('SEARCH_ENRICHER');