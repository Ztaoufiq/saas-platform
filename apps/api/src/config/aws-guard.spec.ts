import { ConfigService } from '@nestjs/config';
import {
  AWS_EMULATOR_ENDPOINT_URL,
  AwsPlatformConfigError,
  assertValidAwsEndpointUrl,
  resolveAwsEndpointUrl,
} from '@saas/shared';
import { assertAwsConfigSafeInStrictEnv } from './aws-guard';
import { Environment } from './env.validation';

function configWith(values: {
  nodeEnv?: Environment | string;
  useEmulator?: boolean;
  endpointUrl?: string;
}): ConfigService {
  return {
    get: (key: string, defaultValue?: unknown) => {
      if (key === 'NODE_ENV') {
        return values.nodeEnv ?? (defaultValue as string);
      }
      if (key === 'aws.useEmulator') {
        return values.useEmulator ?? (defaultValue as boolean);
      }
      if (key === 'aws.endpointUrl') {
        return values.endpointUrl ?? defaultValue;
      }
      return defaultValue;
    },
  } as ConfigService;
}

describe('assertAwsConfigSafeInStrictEnv', () => {
  it('throws when the emulator is enabled in production', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Production, useEmulator: true }),
      ),
    ).toThrow('AWS_USE_EMULATOR=true interdit en production/staging');
  });

  it('throws when the emulator is enabled in staging', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Staging, useEmulator: true }),
      ),
    ).toThrow('AWS_USE_EMULATOR=true interdit en production/staging');
  });

  it('throws when an endpoint override is set in production', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Production,
          endpointUrl: 'https://127.0.0.1:9297',
        }),
      ),
    ).toThrow('AWS_ENDPOINT_URL interdit en production/staging');
  });

  it('throws when an endpoint override is set in staging', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Staging,
          endpointUrl: 'https://custom.aws.internal',
        }),
      ),
    ).toThrow('AWS_ENDPOINT_URL interdit en production/staging');
  });

  it('allows the emulator in development', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Development,
          useEmulator: true,
          endpointUrl: AWS_EMULATOR_ENDPOINT_URL,
        }),
      ),
    ).not.toThrow();
  });

  it('allows the emulator in test', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Test,
          useEmulator: true,
          endpointUrl: AWS_EMULATOR_ENDPOINT_URL,
        }),
      ),
    ).not.toThrow();
  });

  it('is a no-op when flags are absent (defaults)', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(configWith({ nodeEnv: undefined })),
    ).not.toThrow();
  });

  it('allows a clean production config without emulator or endpoint override', () => {
    expect(() =>
      assertAwsConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Production, useEmulator: false }),
      ),
    ).not.toThrow();
  });
});

describe('assertValidAwsEndpointUrl', () => {
  it('accepts an empty value', () => {
    expect(() => assertValidAwsEndpointUrl(undefined)).not.toThrow();
    expect(() => assertValidAwsEndpointUrl('')).not.toThrow();
    expect(() => assertValidAwsEndpointUrl('   ')).not.toThrow();
  });

  it('accepts a valid https URL', () => {
    expect(() =>
      assertValidAwsEndpointUrl('https://127.0.0.1:9297'),
    ).not.toThrow();
  });

  it('rejects an http URL', () => {
    expect(() => assertValidAwsEndpointUrl('http://127.0.0.1:9297')).toThrow(
      AwsPlatformConfigError,
    );
    expect(() => assertValidAwsEndpointUrl('http://127.0.0.1:9297')).toThrow(
      'HTTPS uniquement',
    );
  });

  it('rejects an invalid URL', () => {
    expect(() => assertValidAwsEndpointUrl('not-a-url')).toThrow(
      AwsPlatformConfigError,
    );
    expect(() => assertValidAwsEndpointUrl('not-a-url')).toThrow(
      'AWS_ENDPOINT_URL invalide',
    );
  });
});

describe('resolveAwsEndpointUrl', () => {
  it('returns the emulator endpoint when enabled without an explicit URL', () => {
    expect(resolveAwsEndpointUrl(undefined, true)).toBe(AWS_EMULATOR_ENDPOINT_URL);
    expect(resolveAwsEndpointUrl('', true)).toBe(AWS_EMULATOR_ENDPOINT_URL);
  });

  it('returns the provided https URL when set', () => {
    expect(resolveAwsEndpointUrl('https://custom.example.com', false)).toBe(
      'https://custom.example.com',
    );
  });

  it('keeps the explicit URL even when emulator is enabled', () => {
    expect(resolveAwsEndpointUrl('https://custom.example.com', true)).toBe(
      'https://custom.example.com',
    );
  });

  it('returns undefined when no URL and emulator disabled', () => {
    expect(resolveAwsEndpointUrl(undefined, false)).toBeUndefined();
    expect(resolveAwsEndpointUrl('  ', false)).toBeUndefined();
  });

  it('rejects an invalid explicit URL', () => {
    expect(() => resolveAwsEndpointUrl('http://localhost:4566', false)).toThrow(
      'HTTPS uniquement',
    );
  });
});
