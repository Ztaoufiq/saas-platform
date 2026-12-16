import type { ConfigService } from '@nestjs/config';
import { buildBullRootOptions } from './bull-root-options';

describe('buildBullRootOptions (search)', () => {
  function configWith(values: Record<string, unknown>): ConfigService {
    return {
      get: (key: string, defaultValue?: unknown) =>
        key in values ? values[key] : defaultValue,
    } as ConfigService;
  }

  it('returns the configured Redis connection with null retries', () => {
    const options = buildBullRootOptions(
      configWith({ REDIS_HOST: 'redis.local', REDIS_PORT: 6380 }),
    );

    expect(options).toEqual({
      connection: {
        host: 'redis.local',
        port: 6380,
        db: 0,
        connectTimeout: 2_000,
        maxRetriesPerRequest: null,
      },
    });
  });

  it('falls back to the local Redis defaults', () => {
    const options = buildBullRootOptions(configWith({}));

    expect(options.connection.host).toBe('localhost');
    expect(options.connection.port).toBe(6379);
    expect(options.connection.maxRetriesPerRequest).toBeNull();
  });

  it('passes TLS and AUTH settings to the BullMQ connection', () => {
    const options = buildBullRootOptions(
      configWith({
        REDIS_HOST: 'cache.internal',
        REDIS_PORT: 6380,
        REDIS_PASSWORD: 'token-from-sm',
        REDIS_TLS: 'true',
        REDIS_TLS_CA: 'INLINE PEM',
        REDIS_CONNECT_TIMEOUT_MS: 10_000,
      }),
    );

    expect(options.connection).toMatchObject({
      host: 'cache.internal',
      port: 6380,
      password: 'token-from-sm',
      connectTimeout: 10_000,
      maxRetriesPerRequest: null,
    });
    expect(options.connection.tls).toEqual({
      rejectUnauthorized: true,
      ca: 'INLINE PEM',
    });
  });
});
