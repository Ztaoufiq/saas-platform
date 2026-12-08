import { ConfigService } from '@nestjs/config';
import {
  assertAwsPlatformSafeInStrictEnv,
  assertValidAwsEndpointUrl,
} from '@saas/shared';
import { Environment } from './env.validation';

/**
 * Fails the bootstrap when unsafe AWS settings are used in an environment
 * where they are forbidden (production/staging). No-op elsewhere so
 * development and test suites can use the local AWS emulator.
 *
 * Reads the resolved `aws.*` namespace (single source of truth for effective
 * values, including the default emulator endpoint when `useEmulator=true`).
 */
export function assertAwsConfigSafeInStrictEnv(config: ConfigService): void {
  const nodeEnv = config.get<Environment | string>(
    'NODE_ENV',
    Environment.Development,
  );
  const useEmulator = config.get<boolean>('aws.useEmulator', false);
  const endpointUrl = config.get<string | undefined>('aws.endpointUrl');

  // Validate endpoint shape first so the error is explicit even in dev/test.
  assertValidAwsEndpointUrl(endpointUrl);

  assertAwsPlatformSafeInStrictEnv({
    nodeEnv,
    useEmulator: useEmulator === true,
    endpointUrl,
  });
}
