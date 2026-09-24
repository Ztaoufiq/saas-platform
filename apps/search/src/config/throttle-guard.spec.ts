import { ConfigService } from '@nestjs/config';
import { assertThrottleEnabledInStrictEnv } from './throttle-guard';

describe('assertThrottleEnabledInStrictEnv', () => {
  const config = (throttleEnabled: boolean, nodeEnv: string): ConfigService =>
    new ConfigService({
      THROTTLE_ENABLED: throttleEnabled,
      NODE_ENV: nodeEnv,
    });

  it('accepts the kill-switch in development/test', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(config(false, 'development')),
    ).not.toThrow();
    expect(() =>
      assertThrottleEnabledInStrictEnv(config(false, 'test')),
    ).not.toThrow();
  });

  it('rejects THROTTLE_ENABLED=false in production', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(config(false, 'production')),
    ).toThrow('THROTTLE_ENABLED=false');
  });

  it('rejects THROTTLE_ENABLED=false in staging', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(config(false, 'staging')),
    ).toThrow('THROTTLE_ENABLED=false');
  });

  it('accepts a case-insensitive node env name', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(config(false, 'Production')),
    ).toThrow('THROTTLE_ENABLED=false');
    expect(() =>
      assertThrottleEnabledInStrictEnv(config(true, 'production')),
    ).not.toThrow();
  });

  it('defaults to enabled when the config is missing the flag', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(
        new ConfigService({ NODE_ENV: 'production' }),
      ),
    ).not.toThrow();
  });
});