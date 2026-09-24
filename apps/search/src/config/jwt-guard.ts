import { ConfigService } from '@nestjs/config';

const STRICT_ENVIRONMENTS: ReadonlySet<string> = new Set([
  'production',
  'staging',
]);

/**
 * The worker process must not require JWT_SECRET, but the HTTP API in
 * production/staging MUST be configured to reject bogus tokens. Failing the
 * bootstrap (instead of serving 401s everywhere) makes the misconfiguration
 * loud.
 */
export function assertJwtSecretConfiguredInStrictEnv(config: ConfigService): void {
  const nodeEnv = config
    .get<string>('NODE_ENV', 'development')
    .trim()
    .toLowerCase();

  if (!STRICT_ENVIRONMENTS.has(nodeEnv)) {
    return;
  }

  const secret = config.get<string>('JWT_SECRET', '').trim();
  if (secret.length < 16) {
    throw new Error(
      'JWT_SECRET (>= 16 caractères) requis en production/staging pour vérifier les access tokens',
    );
  }
}