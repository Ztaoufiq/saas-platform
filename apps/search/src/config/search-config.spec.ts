import { SearchEnvironmentVariables, validateSearchConfig } from './search-config';

describe('validateSearchConfig', () => {
  it('accepts defaults when no variables are set', () => {
    const validated = validateSearchConfig({});
    expect(validated).toBeInstanceOf(SearchEnvironmentVariables);
    expect(validated.REDIS_HOST).toBe('localhost');
    expect(validated.REDIS_PORT).toBe(6379);
    expect(validated.SEARCH_DEDUP_TTL_SECONDS).toBe(604_800);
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
});