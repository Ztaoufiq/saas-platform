import { ConfigService } from '@nestjs/config';
import { AWS_EMULATOR_ENDPOINT_URL } from '@saas/shared';
import { assertAwsConfigSafeInStrictEnv } from './aws-guard';

describe('assertAwsConfigSafeInStrictEnv (search)', () => {
  const config = (values: {
    nodeEnv?: string;
    useEmulator?: boolean;
    endpointUrl?: string;
  }): ConfigService =>
    new ConfigService({
      NODE_ENV: values.nodeEnv ?? 'development',
      aws: {
        useEmulator: values.useEmulator ?? false,
        endpointUrl: values.endpointUrl,
      },
    });

  it('rejects the emulator in production', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({ nodeEnv: 'production', useEmulator: true }),
      ),
    ).toThrow('AWS_USE_EMULATOR=true interdit en production/staging');
  });

  it('rejects the emulator in staging', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({ nodeEnv: 'staging', useEmulator: true }),
      ),
    ).toThrow('AWS_USE_EMULATOR=true interdit en production/staging');
  });

  it('rejects an endpoint override in production', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({
          nodeEnv: 'production',
          endpointUrl: 'https://127.0.0.1:9297',
        }),
      ),
    ).toThrow('AWS_ENDPOINT_URL interdit en production/staging');
  });

  it('rejects an endpoint override in staging', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({
          nodeEnv: 'staging',
          endpointUrl: 'https://custom.aws.internal',
        }),
      ),
    ).toThrow('AWS_ENDPOINT_URL interdit en production/staging');
  });

  it('allows the emulator in development and test with a resolved endpoint', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({
          nodeEnv: 'development',
          useEmulator: true,
          endpointUrl: AWS_EMULATOR_ENDPOINT_URL,
        }),
      ),
    ).not.toThrow();
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({
          nodeEnv: 'test',
          useEmulator: true,
          endpointUrl: AWS_EMULATOR_ENDPOINT_URL,
        }),
      ),
    ).not.toThrow();
  });

  it('allows the emulator when the endpoint was resolved by the namespace (default emulator URL)', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({
          nodeEnv: 'development',
          useEmulator: true,
          endpointUrl: AWS_EMULATOR_ENDPOINT_URL,
        }),
      ),
    ).not.toThrow();
  });

  it('is a no-op when flags are absent (defaults)', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(config({ nodeEnv: 'development' })),
    ).not.toThrow();
  });

  it('rejects an invalid endpoint URL shape', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({ nodeEnv: 'development', endpointUrl: 'http://localhost:4566' }),
      ),
    ).toThrow('HTTPS uniquement');
  });

  it('accepts a case-insensitive strict env name', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        config({ nodeEnv: 'Production', useEmulator: true }),
      ),
    ).toThrow('AWS_USE_EMULATOR=true interdit en production/staging');
  });
});
