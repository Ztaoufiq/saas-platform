import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildRedisOptions,
  buildRedisOptionsFromConfig,
  toIORedisOptions,
  toNodeRedisClientOptions,
} from './redis-options';

describe('buildRedisOptions', () => {
  it('preserves local development defaults', () => {
    const options = buildRedisOptions({});

    expect(options).toEqual({
      host: 'localhost',
      port: 6379,
      url: 'redis://localhost:6379',
      db: 0,
      connectTimeoutMs: 2_000,
      maxRetriesPerRequest: 3,
    });
  });

  it('uses a finite retry count for clients and null for BullMQ', () => {
    expect(buildRedisOptions({}).maxRetriesPerRequest).toBe(3);
    expect(buildRedisOptions({}, 'bullmq').maxRetriesPerRequest).toBeNull();
    expect(
      buildRedisOptions({ REDIS_MAX_RETRIES_PER_REQUEST: '5' }, 'bullmq')
        .maxRetriesPerRequest,
    ).toBeNull();
    expect(
      buildRedisOptions({ REDIS_MAX_RETRIES_PER_REQUEST: '5' }).maxRetriesPerRequest,
    ).toBe(5);
  });

  it('enables TLS with a CA path and a rediss URL', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'redis-ca-'));
    const caPath = path.join(dir, 'ca.pem');
    fs.writeFileSync(caPath, 'PEM CONTENT\n');

    try {
      const options = buildRedisOptions({
        REDIS_HOST: 'cache.internal',
        REDIS_TLS: 'true',
        REDIS_TLS_CA_PATH: caPath,
      });

      expect(options.url).toBe('rediss://cache.internal:6379');
      expect(options.tls).toEqual({
        rejectUnauthorized: true,
        ca: 'PEM CONTENT\n',
      });

      const ioredis = toIORedisOptions(options);
      expect(ioredis.tls).toEqual({
        rejectUnauthorized: true,
        ca: 'PEM CONTENT\n',
      });
      expect(ioredis.connectTimeout).toBe(2_000);

      const nodeRedis = toNodeRedisClientOptions(options);
      expect(nodeRedis.url).toBe('rediss://cache.internal:6379');
      expect(nodeRedis.socket).toEqual({
        tls: true,
        rejectUnauthorized: true,
        ca: 'PEM CONTENT\n',
        connectTimeout: 2_000,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('defaults rejectUnauthorized to true and supports inline CA when TLS is on', () => {
    const options = buildRedisOptions({
      REDIS_TLS: 'TRUE',
      REDIS_TLS_CA: 'INLINE PEM',
      REDIS_TLS_REJECT_UNAUTHORIZED: 'true',
    });

    expect(options.tls).toEqual({ rejectUnauthorized: true, ca: 'INLINE PEM' });
    expect(
      buildRedisOptions({ REDIS_TLS: 'true' }).tls?.rejectUnauthorized,
    ).toBe(true);
  });

  it('passes AUTH credentials as separate fields and never in the URL', () => {
    const options = buildRedisOptions({
      REDIS_HOST: 'cache.internal',
      REDIS_USERNAME: 'default',
      REDIS_PASSWORD: 'super-secret-token',
      REDIS_DB: '2',
    });

    expect(options.username).toBe('default');
    expect(options.password).toBe('super-secret-token');
    expect(options.url).toBe('redis://cache.internal:6379');
    expect(options.url).not.toContain('super-secret-token');
    expect(toNodeRedisClientOptions(options)).toMatchObject({
      username: 'default',
      password: 'super-secret-token',
      database: 2,
      socket: { tls: false, connectTimeout: 2_000 },
    });
    expect(toIORedisOptions(options)).toMatchObject({
      db: 2,
      maxRetriesPerRequest: 3,
    });
  });

  it('parses rediss URLs (credentials, db, TLS) without leaking the token', () => {
    const options = buildRedisOptions({
      REDIS_URL: 'rediss://:p%40ss@cache.internal:6380/3',
    });

    expect(options.host).toBe('cache.internal');
    expect(options.port).toBe(6380);
    expect(options.db).toBe(3);
    expect(options.password).toBe('p@ss');
    expect(options.url).toBe('rediss://cache.internal:6380');
    expect(options.url).not.toContain('p%40ss');
    expect(options.tls).toEqual({ rejectUnauthorized: true });
  });

  it('lets explicit component variables override REDIS_URL values', () => {
    const options = buildRedisOptions({
      REDIS_URL: 'rediss://:from-url@cache.internal:6380/1',
      REDIS_HOST: 'override.internal',
      REDIS_PASSWORD: 'from-env',
      REDIS_TLS: 'false',
    });

    expect(options.host).toBe('override.internal');
    expect(options.password).toBe('from-env');
    expect(options.url).toBe('redis://override.internal:6380');
    expect(options.tls).toBeUndefined();
  });

  it('rejects invalid REDIS_URL without exposing its contents', () => {
    expect(() => buildRedisOptions({ REDIS_URL: 'http://cache.internal' })).toThrow(
      'REDIS_URL must use redis:// or rediss://',
    );
    expect(() => buildRedisOptions({ REDIS_URL: 'not a url' })).toThrow(
      'REDIS_URL is invalid',
    );
  });

  it('throws a clear error with cause when the CA file is unreadable', () => {
    let error: unknown;
    try {
      buildRedisOptions({ REDIS_TLS: 'true', REDIS_TLS_CA_PATH: '/missing/ca.pem' });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('REDIS_TLS_CA_PATH could not be read');
    expect(error).toHaveProperty('cause');
  });

  it('throws a clear error when the CA file is empty', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'redis-ca-'));
    const caPath = path.join(dir, 'empty.pem');
    fs.writeFileSync(caPath, '   \n');

    try {
      expect(() =>
        buildRedisOptions({ REDIS_TLS: 'true', REDIS_TLS_CA_PATH: caPath }),
      ).toThrow('REDIS_TLS_CA_PATH points to an empty file');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not read the CA when TLS is disabled', () => {
    expect(() =>
      buildRedisOptions({
        REDIS_TLS_CA_PATH: '/missing/ca.pem',
        REDIS_PASSWORD: 'ignored-read',
      }),
    ).not.toThrow();
  });

  it('builds options from the redis.* config namespace', () => {
    const options = buildRedisOptionsFromConfig(
      {
        get: (key: string, defaultValue?: string | number | boolean) => {
          const values: Record<string, string | number | boolean> = {
            'redis.host': 'cache.internal',
            'redis.port': 6380,
            'redis.password': 'token-from-sm',
            'redis.tls': true,
            'redis.connectTimeoutMs': 5_000,
          };
          return key in values ? values[key] : defaultValue;
        },
      },
      'bullmq',
    );

    expect(options.host).toBe('cache.internal');
    expect(options.password).toBe('token-from-sm');
    expect(options.url).toBe('rediss://cache.internal:6380');
    expect(options.connectTimeoutMs).toBe(5_000);
    expect(toIORedisOptions(options).maxRetriesPerRequest).toBeNull();
  });
});
