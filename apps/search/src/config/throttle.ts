import { ConfigService } from '@nestjs/config';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';

/**
 * Maps the throttle env vars to the throttler module options. With an empty
 * `throttlers` array the global guard becomes a no-op, so THROTTLE_ENABLED=false
 * fully disables rate limiting (dev/test only; see
 * `assertThrottleEnabledInStrictEnv` which rejects it in production/staging).
 */
export function buildThrottlerOptions(
  config: ConfigService,
): ThrottlerModuleOptions {
  const enabled = config.get<boolean>('THROTTLE_ENABLED', true);
  const ttlMs = config.get<number>('THROTTLE_TTL_SECONDS', 60) * 1000;
  const limit = config.get<number>('THROTTLE_LIMIT', 100);

  return {
    throttlers: enabled ? [{ ttl: ttlMs, limit }] : [],
  };
}