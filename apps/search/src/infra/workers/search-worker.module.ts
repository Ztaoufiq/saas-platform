import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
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
import { awsConfig } from '../../config/aws-config';
import { buildSearchMongoConnectionOptions } from '../../config/mongo-options';
import { buildSearchPostgresConnectionOptions } from '../../config/postgres-options';
import { validateSearchConfig } from '../../config/search-config';
import { CorrelationModule } from '../correlation/correlation.module';
import { MongoSearchDedupStore } from '../dedup/mongo-search-dedup.store';
import {
  SEARCH_PROCESSED_EVENT_MODEL,
  createSearchProcessedEventSchema,
} from '../dedup/schemas/search-processed-event.schema';
import { PgSourceEnricher } from '../extract/pg-source.enricher';
import { PromClientMetricsCollector } from '../metrics/prom-client-metrics.collector';
import { buildBullRootOptions } from '../queue/bull-root-options';
import { SearchIndexerProcessor } from '../queue/search-indexer.processor';
import { ReadInvoiceEntity } from '../read-models/read-invoice.entity';
import { ReadProjectEntity } from '../read-models/read-project.entity';
import { ReadUserEntity } from '../read-models/read-user.entity';
import { ElasticsearchModule } from '../search/elasticsearch.module';

/**
 * Composition root of the dedicated search worker process (start:worker).
 *
 * It boots ONLY the `search` queue consumer + its direct dependencies:
 *   - the dedup store (Mongo), the source enricher (read-only Postgres) and
 *     the Elasticsearch index/query adapters
 *   - correlation + metrics (Prometheus) adapters
 *
 * It does NOT expose HTTP endpoints (SRCH-6 wires the SearchModule for that)
 * and only READS the operational databases (Postgres `search_reader` role,
 * Mongo dedup collection), never writes to them — unless the ES index which
 * is its sole write target.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateSearchConfig,
      load: [awsConfig],
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => buildBullRootOptions(config),
    }),
    BullModule.registerQueue({ name: QUEUES.SEARCH }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // buildSearchMongoConnectionOptions reads TLS/retryWrites/topology from env.
        // The URI comes from validated config; the helper never logs the URI.
        const mongo = buildSearchMongoConnectionOptions({
          ...process.env,
          MONGO_URI: config.get<string>('MONGO_URI') ?? process.env.MONGO_URI,
        });
        return {
          uri: mongo.uri,
          ...mongo.options,
        };
      },
    }),
    MongooseModule.forFeatureAsync([
      {
        name: SEARCH_PROCESSED_EVENT_MODEL,
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) =>
          createSearchProcessedEventSchema(
            config.get<number>('SEARCH_DEDUP_TTL_SECONDS', 604_800),
          ),
      },
    ]),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const connection = buildSearchPostgresConnectionOptions(process.env);
        return {
          type: 'postgres',
          host: config.get<string>('POSTGRES_RO_HOST', 'localhost'),
          port: config.get<number>('POSTGRES_RO_PORT', 5432),
          username: config.get<string>('POSTGRES_RO_USER', 'search_reader'),
          password: config.get<string>('POSTGRES_RO_PASSWORD', 'search_reader'),
          database: config.get<string>('POSTGRES_RO_DB', 'saas'),
          // RDS-compatible TLS/pool. SSL is disabled by default for local dev.
          ssl: connection.ssl,
          extra: connection.extra,
          entities: [ReadUserEntity, ReadProjectEntity, ReadInvoiceEntity],
          // synchronize:false — the search worker NEVER writes to Postgres; the
          // `search_reader` role enforces read-only at the database level.
          synchronize: false,
        };
      },
    }),
    ElasticsearchModule,
    CorrelationModule,
  ],
  providers: [
    SearchIndexerProcessor,
    IndexEventUseCase,
    {
      provide: METRICS_COLLECTOR,
      useClass: PromClientMetricsCollector,
    },
    {
      provide: SEARCH_DEDUP_STORE,
      useClass: MongoSearchDedupStore,
    },
    {
      provide: SEARCH_ENRICHER,
      useClass: PgSourceEnricher,
    },
  ],
})
export class SearchWorkerModule {}
