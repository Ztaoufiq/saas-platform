import { ConfigService } from '@nestjs/config';
import { Environment } from './env.validation';
import { assertThrottleEnabledInStrictEnv } from './throttle-guard';

function configWith(
  throttleEnabled: boolean | undefined,
  nodeEnv: Environment = Environment.Development,
): ConfigService {
  return {
    get: (key: string, defaultValue?: unknown) => {
      if (key === 'throttle.enabled') {
        return throttleEnabled ?? (defaultValue as boolean);
      }
      if (key === 'NODE_ENV') {
        return nodeEnv;
      }
      return defaultValue;
    },
  } as ConfigService;
}

describe('assertThrottleEnabledInStrictEnv', () => {
  it('throws when the throttle kill-switch is active in production', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(
        configWith(false, Environment.Production),
      ),
    ).toThrow('THROTTLE_ENABLED=false');
  });

  it('throws when the throttle kill-switch is active in staging', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(configWith(false, Environment.Staging)),
    ).toThrow('THROTTLE_ENABLED=false');
  });

  it('allows the throttle kill-switch in development', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(
        configWith(false, Environment.Development),
      ),
    ).not.toThrow();
  });

  it('allows the throttle kill-switch in test', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(configWith(false, Environment.Test)),
    ).not.toThrow();
  });

  it('does not throw when throttling stays enabled in production', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(configWith(true, Environment.Production)),
    ).not.toThrow();
  });

  it('does not throw when the throttle key is absent (defaults to enabled)', () => {
    expect(() =>
      assertThrottleEnabledInStrictEnv(configWith(undefined)),
    ).not.toThrow();
  });
});