import {
  DEFAULT_REINDEX_BATCH_SIZE,
  DEFAULT_REINDEX_INTERVAL_MS,
  SearchEnvironmentVariables,
  validateSearchConfig,
} from './search-config';

describe('validateSearchConfig', () => {
  it('accepts defaults when no variables are set', () => {
    const validated = validateSearchConfig({});
    expect(validated).toBeInstanceOf(SearchEnvironmentVariables);
    expect(validated.REDIS_HOST).toBe('localhost');
    expect(validated.REDIS_PORT).toBe(6379);
    expect(validated.SEARCH_DEDUP_TTL_SECONDS).toBe(604_800);
  });

  it('defaults the HTTP port to 3003 and honors an override', () => {
    expect(validateSearchConfig({}).PORT).toBe(3003);
    expect(validateSearchConfig({ PORT: '4000' }).PORT).toBe(4000);
  });

  it('honors provided values', () => {
    const validated = validateSearchConfig({
      MONGO_URI: 'mongodb://mongo:27017/search',
      POSTGRES_RO_HOST: 'pg-replica.internal',
      SEARCH_DEDUP_TTL_SECONDS: '3600',
    });
    expect(validated.MONGO_URI).toBe('mongodb://mongo:27017/search');
    expect(validated.POSTGRES_RO_HOST).toBe('pg-replica.internal');
    expect(validated.SEARCH_DEDUP_TTL_SECONDS).toBe(3600);
  });

  it('rejects invalid values', () => {
    expect(() =>
      validateSearchConfig({ REDIS_PORT: 'not-a-number' }),
    ).toThrow(/Invalid search configuration/);
  });

  it('rejects a dedup TTL below the minimum', () => {
    expect(() =>
      validateSearchConfig({ SEARCH_DEDUP_TTL_SECONDS: '10' }),
    ).toThrow(/Invalid search configuration/);
  });

  it('parses the throttle kill-switch from a string', () => {
    expect(validateSearchConfig({ THROTTLE_ENABLED: 'False' }).THROTTLE_ENABLED).toBe(
      false,
    );
    expect(validateSearchConfig({ THROTTLE_ENABLED: 'true' }).THROTTLE_ENABLED).toBe(
      true,
    );
  });

  it('rejects an invalid throttle flag and non-numeric limits', () => {
    expect(() =>
      validateSearchConfig({ THROTTLE_ENABLED: 'maybe' }),
    ).toThrow(/Invalid search configuration/);
    expect(() =>
      validateSearchConfig({ THROTTLE_LIMIT: 'abc' }),
    ).toThrow(/Invalid search configuration/);
    expect(() =>
      validateSearchConfig({ THROTTLE_TTL_SECONDS: '0' }),
    ).toThrow(/Invalid search configuration/);
  });

  it('rejects a JWT secret shorter than 16 characters when set', () => {
    expect(() =>
      validateSearchConfig({ JWT_SECRET: 'short' }),
    ).toThrow(/Invalid search configuration/);
  });

  it('accepts a long enough JWT secret when set', () => {
    const secret = 'a-32-characters-long-jwt-secret-!';
    expect(validateSearchConfig({ JWT_SECRET: secret }).JWT_SECRET).toBe(secret);
  });

  it('normalizes an empty JWT secret to unset', () => {
    const validated = validateSearchConfig({ JWT_SECRET: '   ' });
    expect(validated.JWT_SECRET).toBeUndefined();
  });

  it('honors HTTP defaults when no HTTP variables are set', () => {
    const validated = validateSearchConfig({});
    expect(validated.JWT_SECRET).toBeUndefined();
    expect(validated.THROTTLE_TTL_SECONDS).toBe(60);
    expect(validated.THROTTLE_LIMIT).toBe(100);
    expect(validated.THROTTLE_ENABLED).toBe(true);
  });

  it('defaults the reconciliation interval and batch size', () => {
    const validated = validateSearchConfig({});
    expect(validated.SEARCH_REINDEX_INTERVAL_MS).toBe(
      DEFAULT_REINDEX_INTERVAL_MS,
    );
    expect(validated.SEARCH_REINDEX_INTERVAL_MS).toBe(300_000);
    expect(validated.SEARCH_REINDEX_BATCH_SIZE).toBe(
      DEFAULT_REINDEX_BATCH_SIZE,
    );
    expect(validated.SEARCH_REINDEX_BATCH_SIZE).toBe(50);
  });

  it('honors the configured reconciliation interval and batch size', () => {
    const validated = validateSearchConfig({
      SEARCH_REINDEX_INTERVAL_MS: '60000',
      SEARCH_REINDEX_BATCH_SIZE: '25',
    });
    expect(validated.SEARCH_REINDEX_INTERVAL_MS).toBe(60_000);
    expect(validated.SEARCH_REINDEX_BATCH_SIZE).toBe(25);
  });

  it('rejects reconciliation settings below their minimum', () => {
    expect(() =>
      validateSearchConfig({ SEARCH_REINDEX_INTERVAL_MS: '500' }),
    ).toThrow(/Invalid search configuration/);
    expect(() =>
      validateSearchConfig({ SEARCH_REINDEX_BATCH_SIZE: '0' }),
    ).toThrow(/Invalid search configuration/);
  });

  it('rejects fractional reconciliation settings', () => {
    expect(() =>
      validateSearchConfig({ SEARCH_REINDEX_BATCH_SIZE: '1.5' }),
    ).toThrow(/Invalid search configuration/);
    expect(() =>
      validateSearchConfig({ SEARCH_REINDEX_INTERVAL_MS: '1000.5' }),
    ).toThrow(/Invalid search configuration/);
  });
});