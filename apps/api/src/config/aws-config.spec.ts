import { AWS_EMULATOR_ENDPOINT_URL } from '@saas/shared';
import { buildAwsConfig } from './aws-config';

describe('buildAwsConfig', () => {
  it('applies defaults (region eu-west-1, emulator off)', () => {
    const config = buildAwsConfig({} as NodeJS.ProcessEnv);

    expect(config.region).toBe('eu-west-1');
    expect(config.useEmulator).toBe(false);
    expect(config.endpointUrl).toBeUndefined();
    expect(config.caBundle).toBe('');
    expect(config.sharedCredentialsFile).toBe('');
    expect(config.configFile).toBe('');
    expect(config.ec2MetadataDisabled).toBe(false);
    expect(config.disableHostPrefixInjection).toBe(false);
    expect(config.s3).toEqual({ bucket: '', forcePathStyle: false });
    expect(config.ses).toEqual({ fromAddress: '', configurationSet: '' });
    expect(config.sqs).toEqual({ queueUrlPrefix: '' });
  });

  it('resolves the default emulator endpoint when emulator is enabled without endpoint', () => {
    const config = buildAwsConfig({
      AWS_USE_EMULATOR: 'true',
    } as NodeJS.ProcessEnv);

    expect(config.useEmulator).toBe(true);
    expect(config.endpointUrl).toBe(AWS_EMULATOR_ENDPOINT_URL);
    expect(config.s3.forcePathStyle).toBe(true);
  });

  it('keeps an explicit endpoint and trims values', () => {
    const config = buildAwsConfig({
      AWS_REGION: '  eu-west-1  ',
      AWS_USE_EMULATOR: 'true',
      AWS_ENDPOINT_URL: '  https://custom.example.com  ',
      AWS_S3_BUCKET: '  my-bucket  ',
      AWS_SQS_QUEUE_URL_PREFIX: '  https://sqs.eu-west-1.amazonaws.com/123  ',
    } as NodeJS.ProcessEnv);

    expect(config.region).toBe('eu-west-1');
    expect(config.endpointUrl).toBe('https://custom.example.com');
    expect(config.s3.bucket).toBe('my-bucket');
    expect(config.sqs.queueUrlPrefix).toBe(
      'https://sqs.eu-west-1.amazonaws.com/123',
    );
  });

  it('defaults s3.forcePathStyle to useEmulator but allows an explicit override', () => {
    const emulatorDefault = buildAwsConfig({
      AWS_USE_EMULATOR: 'true',
    } as NodeJS.ProcessEnv);
    expect(emulatorDefault.s3.forcePathStyle).toBe(true);

    const overridden = buildAwsConfig({
      AWS_USE_EMULATOR: 'true',
      AWS_S3_FORCE_PATH_STYLE: 'false',
    } as NodeJS.ProcessEnv);
    expect(overridden.s3.forcePathStyle).toBe(false);

    const forcedOffEmulator = buildAwsConfig({
      AWS_USE_EMULATOR: 'false',
      AWS_S3_FORCE_PATH_STYLE: 'true',
    } as NodeJS.ProcessEnv);
    expect(forcedOffEmulator.s3.forcePathStyle).toBe(true);
  });

  it('returns empty strings for missing optional string values', () => {
    const config = buildAwsConfig({ AWS_REGION: 'eu-west-3' } as NodeJS.ProcessEnv);

    expect(config.region).toBe('eu-west-3');
    expect(config.caBundle).toBe('');
    expect(config.ses.fromAddress).toBe('');
    expect(config.ses.configurationSet).toBe('');
  });
});
