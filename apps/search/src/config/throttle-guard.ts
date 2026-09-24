import { ConfigService } from '@nestjs/config';

const STRICT_THROTTLE_ENVIRONMENTS: ReadonlySet<string> = new Set([
  'production',
  'staging',
]);

/**
 * Fails the bootstrap when THROTTLE_ENABLED=false is used in an environment
 * where rate limiting is mandatory (production/staging). No-op elsewhere so
 * development and test suites can keep using the kill-switch.
 */
export function assertThrottleEnabledInStrictEnv(config: ConfigService): void {
  const throttleEnabled = config.get<boolean>('THROTTLE_ENABLED', true);
  const nodeEnv = config
    .get<string>('NODE_ENV', 'development')
    .trim()
    .toLowerCase();

  if (
    throttleEnabled === false &&
    STRICT_THROTTLE_ENVIRONMENTS.has(nodeEnv)
  ) {
    throw new Error(
      "THROTTLE_ENABLED=false interdit en production/staging : risque d'exposition aux abus",
    );
  }
}