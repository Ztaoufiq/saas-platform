import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '@saas/shared';
import { DeleteIndexedResourceUseCase } from '../../core/application/use-cases/delete-indexed-resource.use-case';
import { ReconcileIndexUseCase } from '../../core/application/use-cases/reconcile-index.use-case';
import { SearchUseCase } from '../../core/application/use-cases/search.use-case';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtVerifyingGuard } from '../../common/tenancy/jwt-verifying.guard';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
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
import { buildBullRootOptions } from '../../infra/queue/bull-root-options';
import { SearchReconcileProcessor } from '../../infra/reconcile/search-reconcile.processor';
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
  imports: [
    ElasticsearchModule,
    ConfigModule,
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => buildBullRootOptions(config),
    }),
    BullModule.registerQueue({ name: QUEUES.SEARCH_RECONCILE }),
  ],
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
      ) => new ReconcileIndexUseCase(sourceRepository, indexRepository),
      inject: [SEARCH_SOURCE_REPOSITORY, SEARCH_INDEX_REPOSITORY],
    },
    {
      provide: DeleteIndexedResourceUseCase,
      useFactory: (indexRepository: SearchIndexRepository) =>
        new DeleteIndexedResourceUseCase(indexRepository),
      inject: [SEARCH_INDEX_REPOSITORY],
    },
    SearchReconcileProcessor,
  ],
})
export class SearchModule {}