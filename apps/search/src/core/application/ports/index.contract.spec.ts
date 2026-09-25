import { CORRELATION_CONTEXT, type CorrelationContext } from './correlation-context';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from './metrics-collector.port';
import { SEARCH_DEDUP_STORE, type SearchDedupStore } from './search-dedup.store';
import { SEARCH_ENRICHER, type SearchEnricher } from './search-enricher';
import {
  SEARCH_INDEX_REPOSITORY,
  type SearchIndexRepository,
} from './search-index.repository';
import {
  SEARCH_QUERY_REPOSITORY,
  type SearchQueryRepository,
} from './search-query.repository';
import {
  SEARCH_SOURCE_REPOSITORY,
  type SearchSourceRepository,
} from './search-source.repository';

describe('search core ports contract', () => {
  it('exposes a unique DI symbol per port', () => {
    const symbols = [
      SEARCH_INDEX_REPOSITORY,
      SEARCH_QUERY_REPOSITORY,
      SEARCH_ENRICHER,
      SEARCH_DEDUP_STORE,
      SEARCH_SOURCE_REPOSITORY,
      METRICS_COLLECTOR,
      CORRELATION_CONTEXT,
    ];

    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it('framework-free contracts: typed mocks satisfy every port', () => {
    const indexRepository: SearchIndexRepository = {
      upsert: jest.fn(),
      byResource: jest.fn(),
      delete: jest.fn(),
      bulkUpsert: jest.fn(),
      countByTenant: jest.fn(),
    };
    const queryRepository: SearchQueryRepository = { search: jest.fn() };
    const enricher: SearchEnricher = { enrich: jest.fn() };
    const dedupStore: SearchDedupStore = {
      checkAndMark: jest.fn(),
      unmark: jest.fn(),
    };
    const sourceRepository: SearchSourceRepository = {
      listForTenant: jest.fn(),
      listTenantIds: jest.fn(),
    };
    const metrics: MetricsCollector = {
      recordJobProcessed: jest.fn(),
      recordJobFailed: jest.fn(),
      updateQueueDepth: jest.fn(),
      incSearchIndexed: jest.fn(),
      recordSearchReconcileLag: jest.fn(),
      categorizeError: jest.fn(),
      getMetricsText: jest.fn(),
    };
    const correlationContext: CorrelationContext = {
      getCorrelationId: jest.fn(),
      runWithCorrelationId: jest.fn(),
    };

    expect(indexRepository).toBeDefined();
    expect(queryRepository).toBeDefined();
    expect(enricher).toBeDefined();
    expect(dedupStore).toBeDefined();
    expect(sourceRepository).toBeDefined();
    expect(metrics).toBeDefined();
    expect(correlationContext).toBeDefined();
  });
});