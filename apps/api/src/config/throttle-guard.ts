import { ConfigService } from '@nestjs/config';
import { Environment } from './env.validation';

// Environments where rate limiting is mandatory by spec. The kill-switch is
// only tolerated in development/test.
const STRICT_THROTTLE_ENVIRONMENTS: ReadonlySet<Environment> = new Set([
  Environment.Production,
  Environment.Staging,
]);

/**
 * Fails the bootstrap when THROTTLE_ENABLED=false is used in an environment
 * where rate limiting is mandatory (production/staging). No-op elsewhere so
 * development and test suites can keep using the kill-switch.
 */
export function assertThrottleEnabledInStrictEnv(config: ConfigService): void {
  const throttleEnabled = config.get<boolean>('throttle.enabled', true);
  const nodeEnv = config.get<Environment>(
    'NODE_ENV',
    Environment.Development,
  );

  if (
    throttleEnabled === false &&
    STRICT_THROTTLE_ENVIRONMENTS.has(nodeEnv)
  ) {
    throw new Error(
      "THROTTLE_ENABLED=false interdit en production/staging : risque d'exposition aux abus",
    );
  }
}