import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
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
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6379),
          connectTimeout: 2000,
          lazyConnect: true,
        });
      },
      inject: [ConfigService],
    },
  ],
})
export class HealthModule {}
