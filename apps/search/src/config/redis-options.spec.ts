import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildRedisOptions,
  buildRedisOptionsFromConfig,
  toIORedisOptions,
} from './redis-options';

describe('buildRedisOptions (search)', () => {
  it('preserves local development defaults', () => {
    expect(buildRedisOptions({})).toEqual({
      host: 'localhost',
      port: 6379,
      url: 'redis://localhost:6379',
      db: 0,
      connectTimeoutMs: 2_000,
      maxRetriesPerRequest: 3,
    });
  });

  it('forces null retries for BullMQ while clients keep a finite value', () => {
    expect(buildRedisOptions({}, 'bullmq').maxRetriesPerRequest).toBeNull();
    expect(
      toIORedisOptions(buildRedisOptions({}, 'bullmq')).maxRetriesPerRequest,
    ).toBeNull();
    expect(buildRedisOptions({}, 'client').maxRetriesPerRequest).toBe(3);
  });

  it('adds TLS options and a rediss URL from a CA file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'redis-ca-'));
    const caPath = path.join(dir, 'ca.pem');
    fs.writeFileSync(caPath, 'PEM CONTENT\n');

    try {
      const options = buildRedisOptions({
        REDIS_TLS: 'true',
        REDIS_TLS_CA_PATH: caPath,
        REDIS_TLS_REJECT_UNAUTHORIZED: 'false',
      });

      expect(options.url).toBe('rediss://localhost:6379');
      expect(options.tls).toEqual({ rejectUnauthorized: false, ca: 'PEM CONTENT\n' });
      expect(toIORedisOptions(options).tls).toEqual({
        rejectUnauthorized: false,
        ca: 'PEM CONTENT\n',
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses rediss URLs and keeps the token out of the returned URL', () => {
    const options = buildRedisOptions({
      REDIS_URL: 'rediss://:secret%2Ftoken@cache.internal:6380/4',
    });

    expect(options.host).toBe('cache.internal');
    expect(options.port).toBe(6380);
    expect(options.db).toBe(4);
    expect(options.password).toBe('secret/token');
    expect(options.tls).toEqual({ rejectUnauthorized: true });
    expect(options.url).toBe('rediss://cache.internal:6380');
    expect(options.url).not.toContain('secret');
  });

  it('supports username/password and inline CA', () => {
    const options = buildRedisOptions({
      REDIS_USERNAME: 'default',
      REDIS_PASSWORD: 'token',
      REDIS_TLS: 'true',
      REDIS_TLS_CA: 'INLINE PEM',
    });

    expect(options.username).toBe('default');
    expect(options.password).toBe('token');
    expect(options.tls).toEqual({ rejectUnauthorized: true, ca: 'INLINE PEM' });
  });

  it('rejects invalid REDIS_URL schemes and CA read failures', () => {
    expect(() => buildRedisOptions({ REDIS_URL: 'http://cache.internal' })).toThrow(
      'REDIS_URL must use redis:// or rediss://',
    );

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

  it('builds options from raw REDIS_* config keys', () => {
    const options = buildRedisOptionsFromConfig(
      {
        get: (key: string, defaultValue?: string | number | boolean) => {
          const values: Record<string, string | number | boolean> = {
            REDIS_HOST: 'cache.internal',
            REDIS_PORT: 6380,
            REDIS_PASSWORD: 'token-from-sm',
            REDIS_TLS: true,
          };
          return key in values ? values[key] : defaultValue;
        },
      },
      'bullmq',
    );

    expect(options.host).toBe('cache.internal');
    expect(options.url).toBe('rediss://cache.internal:6380');
    expect(options.password).toBe('token-from-sm');
    expect(toIORedisOptions(options).maxRetriesPerRequest).toBeNull();
  });
});
