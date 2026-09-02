import type { ConfigService } from '@nestjs/config';

/**
 * Builds the shared BullMQ root connection options from the Redis config.
 * Reused by QueueModule (mixed HTTP + workers) and WorkerModule (dedicated
 * consumer process) so the Redis connection never diverges between the two.
 */
export function buildBullRootOptions(config: ConfigService) {
  return {
    connection: {
      host: config.get<string>('redis.host', 'localhost'),
      port: config.get<number>('redis.port', 6379),
    },
  };
}