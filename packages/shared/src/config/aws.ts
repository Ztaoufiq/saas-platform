/**
 * AWS platform configuration helpers shared by the API and search services.
 *
 * Pure, framework-free (no NestJS / AWS SDK). Used by bootstrap guards to
 * fail fast on unsafe AWS settings in strict environments.
 */

export const AWS_DEFAULT_REGION = 'eu-west-1';

export const AWS_EMULATOR_ENDPOINT_URL = 'https://127.0.0.1:9297';

const STRICT_AWS_ENVIRONMENTS: ReadonlySet<string> = new Set([
  'production',
  'staging',
]);

/**
 * Typed error raised when the AWS platform configuration is unsafe.
 * Messages are in French to stay consistent with existing bootstrap guards.
 */
export class AwsPlatformConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AwsPlatformConfigError';
  }
}

function normalize(value: string | undefined): string {
  return (value ?? '').trim();
}

/**
 * Returns true for environments where AWS safety rules are mandatory
 * (production and staging). Matching is case-insensitive and trims whitespace.
 */
export function isStrictAwsEnvironment(nodeEnv: string | undefined): boolean {
  return STRICT_AWS_ENVIRONMENTS.has(normalize(nodeEnv).toLowerCase());
}

/**
 * Validates an AWS endpoint override. An empty/absent value is accepted (the
 * SDK default endpoint is used). Any non-empty value MUST be a valid HTTPS URL.
 *
 * @throws {AwsPlatformConfigError} when the value is not a valid HTTPS URL.
 */
export function assertValidAwsEndpointUrl(
  endpointUrl: string | undefined,
): void {
  const normalized = normalize(endpointUrl);
  if (normalized.length === 0) {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new AwsPlatformConfigError(
      `AWS_ENDPOINT_URL invalide (« ${normalized} ») : une URL HTTPS valide est requise`,
    );
  }

  if (parsed.protocol !== 'https:') {
    throw new AwsPlatformConfigError(
      `AWS_ENDPOINT_URL invalide (« ${normalized} ») : HTTPS uniquement`,
    );
  }
}

/**
 * Resolves the effective AWS endpoint URL.
 *
 * - trims the configured value
 * - when empty and the emulator is enabled, falls back to the local emulator
 *   endpoint (HTTPS, self-signed CA handled outside this helper)
 * - validates the resolved value (HTTPS only)
 *
 * @returns the resolved HTTPS endpoint, or `undefined` when no override applies.
 */
export function resolveAwsEndpointUrl(
  endpointUrl: string | undefined,
  useEmulator: boolean,
): string | undefined {
  const normalized = normalize(endpointUrl);
  const resolved =
    normalized.length === 0 && useEmulator
      ? AWS_EMULATOR_ENDPOINT_URL
      : normalized;

  if (resolved.length === 0) {
    return undefined;
  }

  assertValidAwsEndpointUrl(resolved);
  return resolved;
}

export interface AwsPlatformSafetyInput {
  nodeEnv: string | undefined;
  useEmulator: boolean;
  endpointUrl: string | undefined;
}

/**
 * Fails fast when unsafe AWS settings are used in production/staging.
 * No-op outside strict environments so development/test can use the emulator.
 *
 * @throws {AwsPlatformConfigError} on forbidden emulator or endpoint override.
 */
export function assertAwsPlatformSafeInStrictEnv(
  input: AwsPlatformSafetyInput,
): void {
  if (!isStrictAwsEnvironment(input.nodeEnv)) {
    return;
  }

  if (input.useEmulator) {
    throw new AwsPlatformConfigError(
      'AWS_USE_EMULATOR=true interdit en production/staging : l’émulateur local ne doit jamais être utilisé hors développement/test',
    );
  }

  const endpointUrl = normalize(input.endpointUrl);
  if (endpointUrl.length > 0) {
    throw new AwsPlatformConfigError(
      'AWS_ENDPOINT_URL interdit en production/staging : les services AWS managés doivent utiliser leurs endpoints par défaut',
    );
  }
}
