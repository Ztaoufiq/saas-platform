import { ConfigService } from '@nestjs/config';

/**
 * Shared BullMQ root options for the search service (HTTP API + dedicated
 * worker process): single source of truth for the Redis connection settings,
 * mirroring the API's `buildBullRootOptions` in `apps/api/src/infra/queue`.
 */
export function buildBullRootOptions(config: ConfigService): {
  connection: { host: string; port: number };
} {
  return {
    connection: {
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: config.get<number>('REDIS_PORT', 6379),
    },
  };
}
