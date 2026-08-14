import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Keyv from 'keyv';
import KeyvRedis from '@keyv/redis';

@Module({
  imports: [
    CacheModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const uri = `redis://${config.get<string>('redis.host', 'localhost')}:${config.get<number>(
          'redis.port',
          6379,
        )}`;
        const adapter = new KeyvRedis(uri);
        return {
          stores: [new Keyv(adapter, { ttl: 300_000 })],
        };
      },
    }),
  ],
  exports: [CacheModule],
})
export class RedisCacheModule {}
