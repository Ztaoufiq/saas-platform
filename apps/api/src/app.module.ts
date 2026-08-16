import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import {
  corsConfig,
  databaseConfig,
  jwtConfig,
  oauthConfig,
  redisConfig,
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
      load: [databaseConfig, redisConfig, jwtConfig, oauthConfig, corsConfig],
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
  ],
})
export class AppModule {}
