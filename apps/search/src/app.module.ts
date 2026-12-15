import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { awsConfig } from './config/aws-config';
import { buildSearchPostgresConnectionOptions } from './config/postgres-options';
import { validateSearchConfig } from './config/search-config';
import { buildThrottlerOptions } from './config/throttle';
import { CorrelationModule } from './infra/correlation/correlation.module';
import { ReadInvoiceEntity } from './infra/read-models/read-invoice.entity';
import { ReadProjectEntity } from './infra/read-models/read-project.entity';
import { ReadUserEntity } from './infra/read-models/read-user.entity';
import { MetricsModule } from './modules/monitoring/metrics.module';
import { SearchModule } from './modules/search/search.module';

/**
 * Composition root of the search HTTP API. It serves the search index through
 * Elasticsearch, lists the source of truth through the read-only PostgreSQL
 * `search_reader` role, and never consumes the `search` BullMQ queue (that is
 * the dedicated worker process, `npm run start:worker`). It does own the
 * `search.reconcile` job scheduler though: the periodic reconciliation is a
 * hosted service of the HTTP process, since it needs no worker-only dependency.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateSearchConfig,
      load: [awsConfig],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildThrottlerOptions,
    }),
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
          // synchronize:false — the search service NEVER writes to Postgres; the
          // `search_reader` role enforces read-only at the database level.
          synchronize: false,
        };
      },
    }),
    CorrelationModule,
    MetricsModule,
    SearchModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}