import { AWS_DEFAULT_REGION } from '@saas/shared';
import {
  buildAwsBaseClientOptions,
  buildAwsS3ClientOptions,
} from './aws-client-options';
import { AwsClientConfigurationError } from './aws-errors';

describe('buildAwsBaseClientOptions', () => {
  it('defaults the region to AWS_DEFAULT_REGION when missing', () => {
    expect(buildAwsBaseClientOptions({})).toEqual({
      region: AWS_DEFAULT_REGION,
    });
  });

  it('trims the region and endpoint', () => {
    expect(
      buildAwsBaseClientOptions({
        region: '  eu-west-3  ',
        endpointUrl: '  https://127.0.0.1:9297  ',
      }),
    ).toEqual({
      region: 'eu-west-3',
      endpointUrl: 'https://127.0.0.1:9297',
    });
  });

  it('omits endpointUrl when it is empty after trim', () => {
    expect(
      buildAwsBaseClientOptions({
        region: 'eu-west-1',
        endpointUrl: '   ',
      }),
    ).toEqual({ region: 'eu-west-1' });
  });

  it('omits endpointUrl when it is undefined', () => {
    expect(
      buildAwsBaseClientOptions({
        region: 'eu-west-1',
        endpointUrl: undefined,
      }),
    ).toEqual({ region: 'eu-west-1' });
  });

  it('throws AwsClientConfigurationError when region is explicitly blank', () => {
    expect(() => buildAwsBaseClientOptions({ region: '   ' })).toThrow(
      AwsClientConfigurationError,
    );
    expect(() => buildAwsBaseClientOptions({ region: '' })).toThrow(
      'La région AWS est invalide',
    );
  });
});

describe('buildAwsS3ClientOptions', () => {
  it('sets forcePathStyle to true only when strictly true', () => {
    expect(
      buildAwsS3ClientOptions({
        region: 'eu-west-1',
        endpointUrl: 'https://127.0.0.1:9297',
        forcePathStyle: true,
      }),
    ).toEqual({
      region: 'eu-west-1',
      endpointUrl: 'https://127.0.0.1:9297',
      forcePathStyle: true,
    });
  });

  it('sets forcePathStyle to false when false', () => {
    expect(
      buildAwsS3ClientOptions({ region: 'eu-west-1', forcePathStyle: false }),
    ).toEqual({ region: 'eu-west-1', forcePathStyle: false });
  });

  it('sets forcePathStyle to false when undefined', () => {
    expect(buildAwsS3ClientOptions({ region: 'eu-west-1' })).toEqual({
      region: 'eu-west-1',
      forcePathStyle: false,
    });
  });

  it('keeps endpoint undefined when no endpoint is provided', () => {
    const options = buildAwsS3ClientOptions({
      region: 'eu-west-1',
      forcePathStyle: true,
    });

    expect(options).not.toHaveProperty('endpointUrl');
    expect(options.forcePathStyle).toBe(true);
  });

  it('inherits base normalization (region default + endpoint trim)', () => {
    expect(
      buildAwsS3ClientOptions({
        region: undefined,
        endpointUrl: ' https://localhost:9297 ',
        forcePathStyle: true,
      }),
    ).toEqual({
      region: AWS_DEFAULT_REGION,
      endpointUrl: 'https://localhost:9297',
      forcePathStyle: true,
    });
  });
});
