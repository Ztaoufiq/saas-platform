import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Keyv from 'keyv';
import KeyvRedis from '@keyv/redis';
import {
  buildRedisOptionsFromConfig,
  toNodeRedisClientOptions,
} from '../../config/redis-options';

@Module({
  imports: [
    CacheModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const options = buildRedisOptionsFromConfig(config);
        // @keyv/redis v5 uses node-redis: URL (credentials-free) + separate
        // AUTH options + socket TLS. Never log the resolved URL or token.
        const adapter = new KeyvRedis(toNodeRedisClientOptions(options));
        return {
          stores: [new Keyv(adapter, { ttl: 300_000 })],
        };
      },
    }),
  ],
  exports: [CacheModule],
})
export class RedisCacheModule {}
