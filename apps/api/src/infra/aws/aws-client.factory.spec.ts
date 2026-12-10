import { S3Client } from '@aws-sdk/client-s3';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import { ConfigService } from '@nestjs/config';
import { createS3Client, createSesV2Client } from './aws-client.factory';

type EndpointLike = {
  hostname: string;
  port?: number;
  protocol: string;
  path: string;
};

type EndpointResolver = () => Promise<EndpointLike>;
type EndpointProvider = (
  params: Record<string, unknown>,
  context?: Record<string, unknown>,
) => Promise<{ url: URL } | EndpointLike>;

function configWith(values: Record<string, unknown>): ConfigService {
  return {
    get: (key: string, defaultValue?: unknown) =>
      key in values ? values[key] : defaultValue,
  } as unknown as ConfigService;
}

async function resolveEndpoint(
  client: S3Client | SESv2Client,
): Promise<EndpointLike> {
  const config = client.config as unknown as {
    endpoint?: EndpointResolver;
    endpointProvider?: EndpointProvider;
    region: () => Promise<string>;
  };

  // When a custom endpoint is configured, the SDK exposes it as a resolved
  // function. Otherwise the endpoint is derived by the endpointProvider.
  if (typeof config.endpoint === 'function') {
    return config.endpoint();
  }

  if (typeof config.endpointProvider === 'function') {
    const region = await config.region();
    const result = await config.endpointProvider({ Region: region }, {});
    if ('url' in result && result.url instanceof URL) {
      const url = result.url;
      return {
        hostname: url.hostname,
        port: url.port ? Number(url.port) : undefined,
        protocol: url.protocol,
        path: url.pathname,
      };
    }
    return result as EndpointLike;
  }

  throw new Error('Client exposes neither endpoint() nor endpointProvider()');
}

describe('createS3Client', () => {
  it('returns an S3Client configured from the aws.* namespace (emulator)', async () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': 'https://127.0.0.1:9297',
      'aws.s3.forcePathStyle': true,
    });

    const client = createS3Client(config);

    expect(client).toBeInstanceOf(S3Client);
    await expect(client.config.region()).resolves.toBe('eu-west-1');
    expect(client.config.forcePathStyle).toBe(true);

    const endpoint = await resolveEndpoint(client);
    expect(endpoint.hostname).toBe('127.0.0.1');
    expect(endpoint.port).toBe(9297);
    expect(endpoint.protocol).toBe('https:');
  });

  it('uses the AWS default endpoint when no endpointUrl is configured', async () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': undefined,
      'aws.s3.forcePathStyle': false,
    });

    const client = createS3Client(config);

    const endpoint = await resolveEndpoint(client);
    expect(endpoint.hostname).toBe('s3.eu-west-1.amazonaws.com');
    expect(endpoint.protocol).toBe('https:');
    expect(client.config.forcePathStyle).toBe(false);
  });

  it('disables forcePathStyle when the config flag is not true', async () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': undefined,
      'aws.s3.forcePathStyle': undefined,
    });

    const client = createS3Client(config);

    expect(client.config.forcePathStyle).toBe(false);
  });

  it('falls back to the default region when region is missing', async () => {
    const config = configWith({
      'aws.endpointUrl': 'https://127.0.0.1:9297',
      'aws.s3.forcePathStyle': true,
    });

    const client = createS3Client(config);

    await expect(client.config.region()).resolves.toBe('eu-west-1');
  });

  it('does not expose static credentials (uses the default provider chain)', () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': 'https://127.0.0.1:9297',
      'aws.s3.forcePathStyle': true,
    });

    const client = createS3Client(config);

    // The credential provider is the SDK default chain function, not a static
    // { accessKeyId, secretAccessKey } object. We assert we did not inject
    // static credentials.
    const credentials = client.config.credentials as unknown;
    expect(typeof credentials).toBe('function');
  });
});

describe('createSesV2Client', () => {
  it('returns an SESv2Client configured from the aws.* namespace (emulator)', async () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': 'https://127.0.0.1:9297',
    });

    const client = createSesV2Client(config);

    expect(client).toBeInstanceOf(SESv2Client);
    await expect(client.config.region()).resolves.toBe('eu-west-1');

    const endpoint = await resolveEndpoint(client);
    expect(endpoint.hostname).toBe('127.0.0.1');
    expect(endpoint.port).toBe(9297);
    expect(endpoint.protocol).toBe('https:');
  });

  it('uses the AWS default endpoint when no endpointUrl is configured', async () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': undefined,
    });

    const client = createSesV2Client(config);

    const endpoint = await resolveEndpoint(client);
    expect(endpoint.hostname).toBe('email.eu-west-1.amazonaws.com');
    expect(endpoint.protocol).toBe('https:');
  });

  it('does not expose static credentials (uses the default provider chain)', () => {
    const config = configWith({
      'aws.region': 'eu-west-1',
      'aws.endpointUrl': undefined,
    });

    const client = createSesV2Client(config);

    const credentials = client.config.credentials as unknown;
    expect(typeof credentials).toBe('function');
  });
});
