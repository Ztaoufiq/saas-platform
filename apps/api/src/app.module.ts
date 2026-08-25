import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import {
  buildThrottlerOptions,
  corsConfig,
  databaseConfig,
  emailConfig,
  jwtConfig,
  oauthConfig,
  redisConfig,
  throttleConfig,
} from './config/configuration';
import { validateConfig } from './config/env.validation';
import { RedisCacheModule } from './infra/cache/redis-cache.module';
import { PersistenceModule } from './infra/persistence/persistence.module';
import { QueueModule } from './infra/queue/queue.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateConfig,
      load: [
        databaseConfig,
        redisConfig,
        jwtConfig,
        oauthConfig,
        corsConfig,
        throttleConfig,
        emailConfig,
      ],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildThrottlerOptions,
    }),
    PersistenceModule,
    QueueModule,
    RedisCacheModule,
    AuthModule,
    HealthModule,
    TenantsModule,
    UsersModule,
    ProjectsModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    // Global guard: runs before every route-scoped guard (including
    // JwtAuthGuard), so request.user is not available yet. Tracking is IP-based
    // only (default getTracker -> req.ip): keying buckets on unverified JWT
    // claims or the x-tenant-id header would let callers poison other users'
    // buckets (targeted DoS). User/tenant-scoped limits must be added later as
    // route-level guards running after authentication.
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
