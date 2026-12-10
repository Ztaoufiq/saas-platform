import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import {
  buildThrottlerOptions,
  awsConfig,
  corsConfig,
  databaseConfig,
  emailConfig,
  jwtConfig,
  logConfig,
  monitoringConfig,
  n8nConfig,
  oauthConfig,
  platformAdminConfig,
  redisConfig,
  stripeConfig,
  throttleConfig,
  workersConfig,
} from './config/configuration';
import { validateConfig } from './config/env.validation';
import { AwsModule } from './infra/aws/aws.module';
import { ObjectStorageModule } from './infra/storage/object-storage.module';
import { RedisCacheModule } from './infra/cache/redis-cache.module';
import { CorrelationModule } from './infra/correlation/correlation.module';
import { PersistenceModule } from './infra/persistence/persistence.module';
import { QueueModule } from './infra/queue/queue.module';
import { MetricsModule } from './modules/monitoring/metrics.module';
import { AuthModule } from './modules/auth/auth.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { BillingModule } from './modules/billing/billing.module';
import { HealthModule } from './modules/health/health.module';
import { N8nModule } from './modules/n8n/n8n.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const level = config.get<string>('log.level', 'info');
        const format = config.get<string>('log.format', 'pretty');
        return {
          pinoHttp: {
            level,
            transport:
              format === 'pretty'
                ? { target: 'pino-pretty', options: { colorize: true } }
                : undefined,
            silent: config.get<string>('NODE_ENV') === 'test',
          },
        };
      },
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateConfig,
      load: [
        awsConfig,
        databaseConfig,
        redisConfig,
        jwtConfig,
        oauthConfig,
        corsConfig,
        throttleConfig,
        emailConfig,
        logConfig,
        monitoringConfig,
        stripeConfig,
        n8nConfig,
        workersConfig,
        platformAdminConfig,
      ],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildThrottlerOptions,
    }),
    PersistenceModule,
    QueueModule,
    RedisCacheModule,
    CorrelationModule,
    AwsModule,
    ObjectStorageModule,
    AuthModule,
    HealthModule,
    MetricsModule,
    TenantsModule,
    UsersModule,
    ProjectsModule,
    N8nModule,
    BillingModule,
    AnalyticsModule,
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
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestLoggingInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
