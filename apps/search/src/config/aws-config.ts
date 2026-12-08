import { registerAs } from '@nestjs/config';
import {
  AWS_DEFAULT_REGION,
  assertValidAwsEndpointUrl,
  resolveAwsEndpointUrl,
} from '@saas/shared';

function normalize(value: string | undefined): string {
  return (value ?? '').trim();
}

function parseBoolean(value: string | boolean | undefined, defaultValue: boolean): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') {
      return true;
    }
    if (normalized === 'false') {
      return false;
    }
  }
  return defaultValue;
}

function optionalString(value: string | undefined): string {
  return normalize(value);
}

export interface SearchAwsConfig {
  region: string;
  useEmulator: boolean;
  endpointUrl: string | undefined;
  caBundle: string;
  sharedCredentialsFile: string;
  configFile: string;
  ec2MetadataDisabled: boolean;
  disableHostPrefixInjection: boolean;
  s3: {
    bucket: string;
    forcePathStyle: boolean;
  };
  ses: {
    fromAddress: string;
    configurationSet: string;
  };
  sqs: {
    queueUrlPrefix: string;
  };
}

/**
 * Builds the effective AWS platform configuration from raw environment values.
 *
 * This factory is the single source of truth for effective AWS defaults and
 * derived values (region fallback, emulator endpoint resolution, forcePathStyle
 * default). `SearchEnvironmentVariables` only validates/whitelists raw env vars;
 * it does NOT define effective AWS runtime values.
 */
export function buildSearchAwsConfig(
  env: NodeJS.ProcessEnv = process.env,
): SearchAwsConfig {
  const region = normalize(env.AWS_REGION) || AWS_DEFAULT_REGION;
  const useEmulator = parseBoolean(env.AWS_USE_EMULATOR, false);
  const endpointUrl = resolveAwsEndpointUrl(env.AWS_ENDPOINT_URL, useEmulator);

  // Defense in depth: resolveAwsEndpointUrl already validates, but keep the
  // explicit check so the namespace never exposes a non-HTTPS endpoint.
  assertValidAwsEndpointUrl(endpointUrl);

  return {
    region,
    useEmulator,
    endpointUrl,
    caBundle: optionalString(env.AWS_CA_BUNDLE),
    sharedCredentialsFile: optionalString(env.AWS_SHARED_CREDENTIALS_FILE),
    configFile: optionalString(env.AWS_CONFIG_FILE),
    ec2MetadataDisabled: parseBoolean(env.AWS_EC2_METADATA_DISABLED, false),
    disableHostPrefixInjection: parseBoolean(
      env.AWS_DISABLE_HOST_PREFIX_INJECTION,
      false,
    ),
    s3: {
      bucket: optionalString(env.AWS_S3_BUCKET),
      // Path-style addressing is required by the local HTTPS emulator.
      forcePathStyle: parseBoolean(env.AWS_S3_FORCE_PATH_STYLE, useEmulator),
    },
    ses: {
      fromAddress: optionalString(env.AWS_SES_FROM_ADDRESS),
      configurationSet: optionalString(env.AWS_SES_CONFIGURATION_SET),
    },
    // SQS is wired in AWS-6; the prefix is declared now so the config surface
    // is stable across services.
    sqs: {
      queueUrlPrefix: optionalString(env.AWS_SQS_QUEUE_URL_PREFIX),
    },
  };
}

/**
 * AWS platform configuration namespace.
 *
 * Resolves and validates the endpoint shape (HTTPS only) but does NOT enforce
 * the production/staging safety guard: bootstrap code must call
 * `assertAwsConfigSafeInStrictEnv` (see `aws-guard.ts`) so the app fails fast
 * when the emulator or an endpoint override is used in strict environments.
 */
export const awsConfig = registerAs('aws', () => buildSearchAwsConfig(process.env));
