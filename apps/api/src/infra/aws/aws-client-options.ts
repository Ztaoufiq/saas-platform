import { AWS_DEFAULT_REGION } from '@saas/shared';
import { AwsClientConfigurationError } from './aws-errors';

/**
 * Minimal, framework-free options used to build AWS SDK v3 clients.
 *
 * Derived from the resolved `aws.*` config namespace (source of truth). The
 * endpoint shape (HTTPS) is validated at bootstrap/config time; this builder
 * only normalizes values and applies safe defaults for the SDK client factories.
 */

export interface AwsBaseClientOptions {
  region: string;
  endpointUrl?: string;
}

export interface AwsS3ClientOptions extends AwsBaseClientOptions {
  forcePathStyle: boolean;
}

export interface AwsBaseClientOptionsInput {
  region?: string;
  endpointUrl?: string;
}

export interface AwsS3ClientOptionsInput extends AwsBaseClientOptionsInput {
  forcePathStyle?: boolean;
}

function normalizeOptional(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Builds normalized base options shared by all AWS SDK clients.
 *
 * - `region`: trimmed; falls back to `AWS_DEFAULT_REGION` when absent.
 *   An explicitly provided but blank region is rejected.
 * - `endpointUrl`: trimmed; an empty value becomes `undefined` (use the
 *   SDK's default AWS endpoint).
 *
 * @throws {AwsClientConfigurationError} when the region is empty.
 */
export function buildAwsBaseClientOptions(
  input: AwsBaseClientOptionsInput,
): AwsBaseClientOptions {
  const rawRegion = input.region;
  const trimmedRegion =
    typeof rawRegion === 'string' ? rawRegion.trim() : undefined;
  const region =
    trimmedRegion === undefined ? AWS_DEFAULT_REGION : trimmedRegion;
  if (region.length === 0) {
    throw new AwsClientConfigurationError(
      'La région AWS est invalide : une région non vide est requise',
    );
  }

  const endpointUrl = normalizeOptional(input.endpointUrl);
  return endpointUrl === undefined ? { region } : { region, endpointUrl };
}

/**
 * Builds normalized options for the S3 client.
 *
 * `forcePathStyle` is coerced to a strict boolean (only `true` enables it) so
 * mis-typed config values cannot accidentally toggle path-style addressing.
 */
export function buildAwsS3ClientOptions(
  input: AwsS3ClientOptionsInput,
): AwsS3ClientOptions {
  return {
    ...buildAwsBaseClientOptions(input),
    forcePathStyle: input.forcePathStyle === true,
  };
}
