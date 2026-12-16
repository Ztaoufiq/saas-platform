import type { ConfigService } from '@nestjs/config';
import {
  buildRedisOptionsFromConfig,
  toIORedisOptions,
} from '../../config/redis-options';

/**
 * Builds the shared BullMQ root connection options from the Redis config.
 * Reused by QueueModule (mixed HTTP + workers) and WorkerModule (dedicated
 * consumer process) so the Redis connection never diverges between the two.
 *
 * The `bullmq` variant forces `maxRetriesPerRequest: null`: BullMQ workers
 * block on commands and ioredis otherwise rejects long-running blocking calls.
 */
export function buildBullRootOptions(config: ConfigService) {
  return {
    connection: toIORedisOptions(buildRedisOptionsFromConfig(config, 'bullmq')),
  };
}
