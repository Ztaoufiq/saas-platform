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

  it('applies Mongo/DocumentDB defaults when mongo TLS vars are absent', () => {
    const validated = validateSearchConfig({});

    expect(validated.MONGO_TLS).toBe(false);
    expect(validated.MONGO_TLS_REJECT_UNAUTHORIZED).toBe(true);
    expect(validated.MONGO_TLS_CA).toBeUndefined();
    expect(validated.MONGO_TLS_CA_PATH).toBeUndefined();
    expect(validated.MONGO_RETRY_WRITES).toBe(false);
    expect(validated.MONGO_REPLICA_SET).toBeUndefined();
    expect(validated.MONGO_READ_PREFERENCE).toBeUndefined();
    expect(validated.MONGO_DIRECT_CONNECTION).toBeUndefined();
  });

  it('parses Mongo/DocumentDB TLS/topology variables', () => {
    const validated = validateSearchConfig({
      MONGO_TLS: 'true',
      MONGO_TLS_REJECT_UNAUTHORIZED: 'false',
      MONGO_TLS_CA: 'pem',
      MONGO_TLS_CA_PATH: '/etc/ssl/certs/global-bundle.pem',
      MONGO_RETRY_WRITES: 'false',
      MONGO_REPLICA_SET: 'rs0',
      MONGO_READ_PREFERENCE: 'secondaryPreferred',
      MONGO_DIRECT_CONNECTION: 'false',
    });

    expect(validated.MONGO_TLS).toBe(true);
    expect(validated.MONGO_TLS_REJECT_UNAUTHORIZED).toBe(false);
    expect(validated.MONGO_TLS_CA).toBe('pem');
    expect(validated.MONGO_TLS_CA_PATH).toBe('/etc/ssl/certs/global-bundle.pem');
    expect(validated.MONGO_RETRY_WRITES).toBe(false);
    expect(validated.MONGO_REPLICA_SET).toBe('rs0');
    expect(validated.MONGO_READ_PREFERENCE).toBe('secondaryPreferred');
    expect(validated.MONGO_DIRECT_CONNECTION).toBe(false);
  });

  it('rejects invalid Mongo boolean values', () => {
    expect(() => validateSearchConfig({ MONGO_TLS: 'maybe' })).toThrow(
      /Invalid search configuration/,
    );
  });

  it('applies Redis defaults when TLS/AUTH variables are absent', () => {
    const validated = validateSearchConfig({});

    expect(validated.REDIS_HOST).toBe('localhost');
    expect(validated.REDIS_PORT).toBe(6379);
    expect(validated.REDIS_URL).toBeUndefined();
    expect(validated.REDIS_USERNAME).toBeUndefined();
    expect(validated.REDIS_PASSWORD).toBeUndefined();
    expect(validated.REDIS_TLS).toBe(false);
    expect(validated.REDIS_TLS_REJECT_UNAUTHORIZED).toBe(true);
    expect(validated.REDIS_TLS_CA).toBeUndefined();
    expect(validated.REDIS_TLS_CA_PATH).toBeUndefined();
    expect(validated.REDIS_DB).toBe(0);
    expect(validated.REDIS_CONNECT_TIMEOUT_MS).toBe(2_000);
    expect(validated.REDIS_MAX_RETRIES_PER_REQUEST).toBe(3);
  });

  it('parses Redis TLS/AUTH variables from strings', () => {
    const validated = validateSearchConfig({
      REDIS_URL: 'rediss://:token@cache.internal:6379',
      REDIS_USERNAME: 'default',
      REDIS_PASSWORD: 'token',
      REDIS_TLS: 'True',
      REDIS_TLS_REJECT_UNAUTHORIZED: 'false',
      REDIS_TLS_CA: 'pem',
      REDIS_TLS_CA_PATH: '/etc/ssl/certs/global-bundle.pem',
      REDIS_DB: '2',
      REDIS_CONNECT_TIMEOUT_MS: '5000',
      REDIS_MAX_RETRIES_PER_REQUEST: '0',
    });

    expect(validated.REDIS_URL).toBe('rediss://:token@cache.internal:6379');
    expect(validated.REDIS_USERNAME).toBe('default');
    expect(validated.REDIS_PASSWORD).toBe('token');
    expect(validated.REDIS_TLS).toBe(true);
    expect(validated.REDIS_TLS_REJECT_UNAUTHORIZED).toBe(false);
    expect(validated.REDIS_TLS_CA).toBe('pem');
    expect(validated.REDIS_TLS_CA_PATH).toBe('/etc/ssl/certs/global-bundle.pem');
    expect(validated.REDIS_DB).toBe(2);
    expect(validated.REDIS_CONNECT_TIMEOUT_MS).toBe(5_000);
    expect(validated.REDIS_MAX_RETRIES_PER_REQUEST).toBe(0);
  });

  it('rejects invalid Redis booleans and limits', () => {
    expect(() => validateSearchConfig({ REDIS_TLS: 'maybe' })).toThrow(
      /Invalid search configuration/,
    );
    expect(() =>
      validateSearchConfig({ REDIS_TLS_REJECT_UNAUTHORIZED: '1' }),
    ).toThrow(/Invalid search configuration/);
    expect(() => validateSearchConfig({ REDIS_DB: '-1' })).toThrow(
      /Invalid search configuration/,
    );
    expect(() => validateSearchConfig({ REDIS_CONNECT_TIMEOUT_MS: '0' })).toThrow(
      /Invalid search configuration/,
    );
  });

  it('applies AWS defaults when AWS variables are absent', () => {
    const validated = validateSearchConfig({});

    expect(validated.AWS_REGION).toBeUndefined();
    expect(validated.AWS_USE_EMULATOR).toBe(false);
    expect(validated.AWS_ENDPOINT_URL).toBeUndefined();
    expect(validated.AWS_EC2_METADATA_DISABLED).toBe(false);
    expect(validated.AWS_DISABLE_HOST_PREFIX_INJECTION).toBe(false);
    expect(validated.AWS_S3_FORCE_PATH_STYLE).toBe(false);
  });

  it('parses AWS booleans and keeps string fields', () => {
    const validated = validateSearchConfig({
      AWS_REGION: 'eu-west-1',
      AWS_USE_EMULATOR: 'true',
      AWS_ENDPOINT_URL: 'https://127.0.0.1:9297',
      AWS_CA_BUNDLE: '/tmp/ca.pem',
      AWS_SHARED_CREDENTIALS_FILE: '/tmp/credentials',
      AWS_CONFIG_FILE: '/tmp/config',
      AWS_EC2_METADATA_DISABLED: 'true',
      AWS_DISABLE_HOST_PREFIX_INJECTION: 'False',
      AWS_S3_BUCKET: 'search-bucket',
      AWS_S3_FORCE_PATH_STYLE: 'TRUE',
      AWS_SES_FROM_ADDRESS: 'noreply@example.com',
      AWS_SES_CONFIGURATION_SET: 'saas-prod',
      AWS_SQS_QUEUE_URL_PREFIX: 'https://sqs.eu-west-1.amazonaws.com/123',
    });

    expect(validated.AWS_REGION).toBe('eu-west-1');
    expect(validated.AWS_USE_EMULATOR).toBe(true);
    expect(validated.AWS_ENDPOINT_URL).toBe('https://127.0.0.1:9297');
    expect(validated.AWS_CA_BUNDLE).toBe('/tmp/ca.pem');
    expect(validated.AWS_S3_FORCE_PATH_STYLE).toBe(true);
    expect(validated.AWS_EC2_METADATA_DISABLED).toBe(true);
    expect(validated.AWS_DISABLE_HOST_PREFIX_INJECTION).toBe(false);
  });

  it('rejects invalid AWS boolean values', () => {
    expect(() => validateSearchConfig({ AWS_USE_EMULATOR: 'maybe' })).toThrow(
      /Invalid search configuration/,
    );
  });

  it('applies Elasticsearch/OpenSearch defaults when variables are absent', () => {
    const validated = validateSearchConfig({});
    expect(validated.ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED).toBe(true);
    expect(validated.ELASTICSEARCH_TLS_CA).toBeUndefined();
    expect(validated.ELASTICSEARCH_TLS_CA_PATH).toBeUndefined();
    expect(validated.ELASTICSEARCH_INDEX_SHARDS).toBe(1);
    expect(validated.ELASTICSEARCH_INDEX_REPLICAS).toBe(1);
    expect(validated.ELASTICSEARCH_INDEX_REFRESH_INTERVAL).toBe('1s');
    expect(validated.ELASTICSEARCH_ISM_ENABLED).toBe(false);
    expect(validated.ELASTICSEARCH_ISM_RETENTION_DAYS).toBe(365);
  });

  it('parses Elasticsearch/OpenSearch TLS and ISM variables', () => {
    const validated = validateSearchConfig({
      ELASTICSEARCH_TLS_CA_PATH: '/etc/ssl/certs/global-bundle.pem',
      ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED: 'false',
      ELASTICSEARCH_INDEX_SHARDS: '2',
      ELASTICSEARCH_INDEX_REPLICAS: '1',
      ELASTICSEARCH_INDEX_REFRESH_INTERVAL: '5s',
      ELASTICSEARCH_ISM_ENABLED: 'true',
      ELASTICSEARCH_ISM_RETENTION_DAYS: '90',
    });
    expect(validated.ELASTICSEARCH_TLS_CA_PATH).toBe('/etc/ssl/certs/global-bundle.pem');
    expect(validated.ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED).toBe(false);
    expect(validated.ELASTICSEARCH_INDEX_SHARDS).toBe(2);
    expect(validated.ELASTICSEARCH_INDEX_REPLICAS).toBe(1);
    expect(validated.ELASTICSEARCH_INDEX_REFRESH_INTERVAL).toBe('5s');
    expect(validated.ELASTICSEARCH_ISM_ENABLED).toBe(true);
    expect(validated.ELASTICSEARCH_ISM_RETENTION_DAYS).toBe(90);
  });

  it('rejects an invalid Elasticsearch refresh interval', () => {
    expect(() =>
      validateSearchConfig({ ELASTICSEARCH_INDEX_REFRESH_INTERVAL: 'banana' }),
    ).toThrow(/Invalid search configuration/);
    expect(() =>
      validateSearchConfig({ ELASTICSEARCH_INDEX_REFRESH_INTERVAL: '5s' }),
    ).not.toThrow();
  });
});