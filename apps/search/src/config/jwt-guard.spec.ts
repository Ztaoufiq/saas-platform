import { ConfigService } from '@nestjs/config';
import { assertJwtSecretConfiguredInStrictEnv } from './jwt-guard';

describe('assertJwtSecretConfiguredInStrictEnv', () => {
  const config = (secret: string, nodeEnv: string): ConfigService =>
    new ConfigService({ JWT_SECRET: secret, NODE_ENV: nodeEnv });

  it('is a no-op outside production/staging', () => {
    expect(() =>
      assertJwtSecretConfiguredInStrictEnv(config('', 'development')),
    ).not.toThrow();
    expect(() => assertJwtSecretConfiguredInStrictEnv(config('', 'test'))).not.toThrow();
  });

  it('fails the production bootstrap when JWT_SECRET is missing', () => {
    expect(() =>
      assertJwtSecretConfiguredInStrictEnv(config('', 'production')),
    ).toThrow('JWT_SECRET');
  });

  it('fails the staging bootstrap when JWT_SECRET is too short', () => {
    expect(() =>
      assertJwtSecretConfiguredInStrictEnv(config('short', 'staging')),
    ).toThrow('JWT_SECRET');
  });

  it('accepts a long enough secret in strict environments', () => {
    const longSecret = 'a-32-characters-long-jwt-secret-!';
    expect(() =>
      assertJwtSecretConfiguredInStrictEnv(config(longSecret, 'production')),
    ).not.toThrow();
    expect(() =>
      assertJwtSecretConfiguredInStrictEnv(config(longSecret, 'Staging')),
    ).not.toThrow();
  });
});