import type { ConfigService } from '@nestjs/config';
import { buildBullRootOptions } from './bullmq-root-options';

describe('buildBullRootOptions', () => {
  function configWith(host: string, port: number): ConfigService {
    return {
      get: (key: string, defaultValue?: unknown) => {
        if (key === 'redis.host') return host;
        if (key === 'redis.port') return port;
        return defaultValue;
      },
    } as ConfigService;
  }

  it('returns the Redis connection settings from ConfigService', () => {
    const options = buildBullRootOptions(configWith('redis.local', 6380));

    expect(options).toEqual({
      connection: {
        host: 'redis.local',
        port: 6380,
      },
    });
  });

  it('uses defaults when ConfigService returns defaults', () => {
    const options = buildBullRootOptions(configWith('localhost', 6379));

    expect(options.connection.host).toBe('localhost');
    expect(options.connection.port).toBe(6379);
  });
});
