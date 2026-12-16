import type { ConfigService } from '@nestjs/config';
import { buildBullRootOptions } from './bullmq-root-options';

describe('buildBullRootOptions', () => {
  function configWith(values: Record<string, unknown> = {}): ConfigService {
    return {
      get: (key: string, defaultValue?: unknown) =>
        key in values ? values[key] : defaultValue,
    } as ConfigService;
  }

  it('returns BullMQ connection settings from ConfigService with null retries', () => {
    const options = buildBullRootOptions(
      configWith({ 'redis.host': 'redis.local', 'redis.port': 6380 }),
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

  it('uses local defaults when ConfigService returns defaults', () => {
    const options = buildBullRootOptions(configWith());

    expect(options.connection.host).toBe('localhost');
    expect(options.connection.port).toBe(6379);
    expect(options.connection.maxRetriesPerRequest).toBeNull();
  });

  it('passes TLS and AUTH settings to the BullMQ connection', () => {
    const options = buildBullRootOptions(
      configWith({
        'redis.host': 'cache.internal',
        'redis.port': 6380,
        'redis.password': 'token-from-sm',
        'redis.username': 'default',
        'redis.tls': true,
        'redis.tlsCa': 'INLINE PEM',
        'redis.connectTimeoutMs': 10_000,
        'redis.maxRetriesPerRequest': 3,
      }),
    );

    expect(options.connection).toMatchObject({
      host: 'cache.internal',
      port: 6380,
      username: 'default',
      password: 'token-from-sm',
      connectTimeout: 10_000,
      maxRetriesPerRequest: null,
    });
    expect(options.connection.tls).toMatchObject({ rejectUnauthorized: true });
  });
});
