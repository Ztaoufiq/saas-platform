import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '@saas/shared';
import {
  METRICS_COLLECTOR,
} from '../../core/application/ports/metrics-collector.port';
import {
  SEARCH_DEDUP_STORE,
} from '../../core/application/ports/search-dedup.store';
import {
  SEARCH_ENRICHER,
} from '../../core/application/ports/search-enricher';
import { IndexEventUseCase } from '../../core/application/use-cases/index-event.use-case';
import { CorrelationModule } from '../correlation/correlation.module';
import { SearchIndexerProcessor } from '../queue/search-indexer.processor';
import { ElasticsearchModule } from '../search/elasticsearch.module';
import { SearchWorkerModule } from './search-worker.module';

describe('SearchWorkerModule', () => {
  it('registers the search indexer processor and the index use case', () => {
    const providers: unknown[] =
      Reflect.getMetadata('providers', SearchWorkerModule) ?? [];

    expect(providers).toContain(SearchIndexerProcessor);
    expect(providers).toContain(IndexEventUseCase);
  });

  it('binds the worker ports to their infra implementations', () => {
    const providers: { provide: unknown }[] =
      Reflect.getMetadata('providers', SearchWorkerModule) ?? [];

    expect(
      providers.some((p) => p.provide === METRICS_COLLECTOR),
    ).toBe(true);
    expect(providers.some((p) => p.provide === SEARCH_DEDUP_STORE)).toBe(true);
    expect(providers.some((p) => p.provide === SEARCH_ENRICHER)).toBe(true);
  });

  it('imports the Elasticsearch and correlation modules', () => {
    const imports: unknown[] =
      Reflect.getMetadata('imports', SearchWorkerModule) ?? [];

    expect(imports).toContain(ElasticsearchModule);
    expect(imports).toContain(CorrelationModule);
  });

  it('registers the search BullMQ queue', () => {
    const imports: unknown[] =
      Reflect.getMetadata('imports', SearchWorkerModule) ?? [];

    const queueModule = imports.find(
      (entry) =>
        typeof entry === 'object' &&
        entry !== null &&
        (entry as { module?: unknown }).module === BullModule &&
        JSON.stringify(entry).includes(QUEUES.SEARCH),
    );

    expect(queueModule).toBeDefined();
  });
});
