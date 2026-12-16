import { ConfigService } from '@nestjs/config';
import {
  buildRedisOptionsFromConfig,
  toIORedisOptions,
} from '../../config/redis-options';

/**
 * Shared BullMQ root options for the search service (HTTP API + dedicated
 * worker process): single source of truth for the Redis connection settings,
 * mirroring the API's `buildBullRootOptions` in `apps/api/src/infra/queue`.
 *
 * The `bullmq` variant forces `maxRetriesPerRequest: null` so blocking worker
 * connections are not rejected by ioredis.
 */
export function buildBullRootOptions(config: ConfigService): {
  connection: ReturnType<typeof toIORedisOptions>;
} {
  return {
    connection: toIORedisOptions(buildRedisOptionsFromConfig(config, 'bullmq')),
  };
}
