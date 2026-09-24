import { Module } from '@nestjs/common';
import { DeleteIndexedResourceUseCase } from '../../core/application/use-cases/delete-indexed-resource.use-case';
import { ReconcileIndexUseCase } from '../../core/application/use-cases/reconcile-index.use-case';
import { SearchUseCase } from '../../core/application/use-cases/search.use-case';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtVerifyingGuard } from '../../common/tenancy/jwt-verifying.guard';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { METRICS_COLLECTOR } from '../../core/application/ports/metrics-collector.port';
import type { MetricsCollector } from '../../core/application/ports/metrics-collector.port';
import {
  SEARCH_INDEX_REPOSITORY,
  type SearchIndexRepository,
} from '../../core/application/ports/search-index.repository';
import {
  SEARCH_QUERY_REPOSITORY,
  type SearchQueryRepository,
} from '../../core/application/ports/search-query.repository';
import {
  SEARCH_SOURCE_REPOSITORY,
  type SearchSourceRepository,
} from '../../core/application/ports/search-source.repository';
import { PgSearchSourceRepository } from '../../infra/read-models/pg-search-source.repository';
import { ElasticsearchModule } from '../../infra/search/elasticsearch.module';
import { SearchController } from './search.controller';

/**
 * Composition root of the search HTTP API (SRCH-6): wires the core use cases
 * against the Elasticsearch query/index adapters, the read-only Postgres
 * source repository and the local JWT + tenancy guards (via @saas/shared-auth).
 * The global MetricsModule (AppModule) provides METRICS_COLLECTOR; the global
 * CorrelationModule provides CORRELATION_CONTEXT.
 *
 * Use cases are wired through factories (like the API's modules) so the `core/`
 * layer never imports NestJS: class-only providers would lose their
 * `design:paramtypes` metadata (interface parameters erase at runtime), leaving
 * the use cases constructed without their ports.
 */
@Module({
  imports: [ElasticsearchModule],
  controllers: [SearchController],
  providers: [
    JwtVerifyingGuard,
    TenantGuard,
    RolesGuard,
    {
      provide: SEARCH_SOURCE_REPOSITORY,
      useClass: PgSearchSourceRepository,
    },
    {
      provide: SearchUseCase,
      useFactory: (queryRepository: SearchQueryRepository) =>
        new SearchUseCase(queryRepository),
      inject: [SEARCH_QUERY_REPOSITORY],
    },
    {
      provide: ReconcileIndexUseCase,
      useFactory: (
        sourceRepository: SearchSourceRepository,
        indexRepository: SearchIndexRepository,
        metrics: MetricsCollector,
      ) => new ReconcileIndexUseCase(sourceRepository, indexRepository, metrics),
      inject: [SEARCH_SOURCE_REPOSITORY, SEARCH_INDEX_REPOSITORY, METRICS_COLLECTOR],
    },
    {
      provide: DeleteIndexedResourceUseCase,
      useFactory: (indexRepository: SearchIndexRepository) =>
        new DeleteIndexedResourceUseCase(indexRepository),
      inject: [SEARCH_INDEX_REPOSITORY],
    },
  ],
})
export class SearchModule {}