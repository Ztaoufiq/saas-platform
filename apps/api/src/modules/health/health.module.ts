import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import {
  buildRedisOptionsFromConfig,
  toIORedisOptions,
} from '../../config/redis-options';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

const REDIS_CLIENT = 'REDIS_CLIENT';

@Module({
  imports: [TypeOrmModule, ConfigModule],
  controllers: [HealthController],
  providers: [
    HealthService,
    {
      provide: REDIS_CLIENT,
      useFactory: (config: ConfigService) => {
        return new Redis({
          ...toIORedisOptions(buildRedisOptionsFromConfig(config)),
          lazyConnect: true,
        });
      },
      inject: [ConfigService],
    },
  ],
})
export class HealthModule {}
