import type { ConfigService } from '@nestjs/config';
import { buildBullRootOptions } from './bull-root-options';

describe('buildBullRootOptions', () => {
  function configWith(values: Record<string, unknown>): ConfigService {
    return {
      get: (key: string, defaultValue?: unknown) =>
        key in values ? values[key] : defaultValue,
    } as ConfigService;
  }

  it('returns the configured Redis connection settings', () => {
    const options = buildBullRootOptions(
      configWith({ REDIS_HOST: 'redis.local', REDIS_PORT: 6380 }),
    );

    expect(options).toEqual({
      connection: {
        host: 'redis.local',
        port: 6380,
      },
    });
  });

  it('falls back to the local Redis defaults', () => {
    const options = buildBullRootOptions(configWith({}));

    expect(options).toEqual({
      connection: {
        host: 'localhost',
        port: 6379,
      },
    });
  });
});
