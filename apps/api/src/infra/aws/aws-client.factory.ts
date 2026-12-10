import { S3Client } from '@aws-sdk/client-s3';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import type { ConfigService } from '@nestjs/config';
import {
  buildAwsBaseClientOptions,
  buildAwsS3ClientOptions,
} from './aws-client-options';

/**
 * AWS SDK v3 client factories.
 *
 * Source of truth: the resolved `aws.*` ConfigService namespace (loaded from
 * `awsConfig` / buildAwsConfig). Do NOT read `process.env` directly here.
 *
 * Credentials: intentionally NOT provided. The SDK uses its default credential
 * provider chain (env, shared files, container/instance metadata, IRSA/EKS). No
 * static keys are ever created or passed by this code.
 *
 * TLS / local emulator CA: the HTTPS emulator uses a self-signed certificate.
 * Its trust is established at process level via `NODE_EXTRA_CA_CERTS` /
 * `AWS_CA_BUNDLE` (set by `scripts/aws-emulator-env.sh`, see AWS-1). We do not
 * load or inject a custom CA here.
 *
 * These factories perform no network I/O; they only construct client instances.
 */

type AwsConfigReader = Pick<ConfigService, 'get'>;

function readBaseConfig(config: AwsConfigReader): {
  region: string | undefined;
  endpointUrl: string | undefined;
} {
  return {
    region: config.get<string>('aws.region'),
    endpointUrl: config.get<string | undefined>('aws.endpointUrl'),
  };
}

export function createS3Client(config: AwsConfigReader): S3Client {
  const base = readBaseConfig(config);
  const options = buildAwsS3ClientOptions({
    ...base,
    forcePathStyle: config.get<boolean>('aws.s3.forcePathStyle'),
  });

  return new S3Client({
    region: options.region,
    forcePathStyle: options.forcePathStyle,
    ...(options.endpointUrl ? { endpoint: options.endpointUrl } : {}),
  });
}

export function createSesV2Client(config: AwsConfigReader): SESv2Client {
  const base = readBaseConfig(config);
  const options = buildAwsBaseClientOptions(base);

  return new SESv2Client({
    region: options.region,
    ...(options.endpointUrl ? { endpoint: options.endpointUrl } : {}),
  });
}
