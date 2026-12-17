import { EnvironmentVariables, validateConfig } from './env.validation';

describe('validateConfig', () => {
  const validConfig: Record<string, string> = {
    NODE_ENV: 'development',
    PORT: '3001',
    API_PREFIX: '/api',
    API_VERSION: 'v1',
    POSTGRES_HOST: 'localhost',
    POSTGRES_PORT: '5432',
    POSTGRES_USER: 'saas',
    POSTGRES_PASSWORD: 'saas',
    POSTGRES_DB: 'saas',
    MONGO_URI: 'mongodb://localhost:27017/saas',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    JWT_SECRET: 'a-16-chars-secret-key',
    JWT_EXPIRES_IN: '15m',
    REFRESH_TOKEN_EXPIRES_IN: '7d',
    OAUTH_CLIENT_ID: '',
    OAUTH_CLIENT_SECRET: '',
    OAUTH_AUTHORIZATION_URL: 'https://provider/authorize',
    OAUTH_TOKEN_URL: 'https://provider/token',
    OAUTH_USERINFO_URL: 'https://provider/userinfo',
    OAUTH_REDIRECT_URI: 'http://localhost:3001/api/v1/auth/oauth/callback',
    WEB_APP_URL: 'http://localhost:3000',
    CORS_ORIGINS: 'http://localhost:3000',
    TRUST_PROXY: '1',
  };

  function withoutKey(
    source: Record<string, string>,
    key: string,
  ): Record<string, string> {
    const copy = { ...source };
    delete copy[key];
    return copy;
  }

  it('keeps CORS_ORIGINS, WEB_APP_URL and TRUST_PROXY so they reach process.env', () => {
    const validated = validateConfig(validConfig);

    expect(validated).toBeInstanceOf(EnvironmentVariables);
    expect(validated.CORS_ORIGINS).toBe('http://localhost:3000');
    expect(validated.WEB_APP_URL).toBe('http://localhost:3000');
    expect(validated.TRUST_PROXY).toBe('1');
  });

  it('treats CORS_ORIGINS, WEB_APP_URL and TRUST_PROXY as optional', () => {
    const validated = validateConfig(
      withoutKey(
        withoutKey(withoutKey(validConfig, 'CORS_ORIGINS'), 'WEB_APP_URL'),
        'TRUST_PROXY',
      ),
    );

    expect(validated.CORS_ORIGINS).toBeUndefined();
    expect(validated.WEB_APP_URL).toBeUndefined();
    expect(validated.TRUST_PROXY).toBeUndefined();
  });

  it('throws when a required variable is missing', () => {
    expect(() =>
      validateConfig(withoutKey(validConfig, 'JWT_SECRET')),
    ).toThrow('Configuration invalide');
  });

  it('applies throttle defaults when throttle variables are absent', () => {
    const validated = validateConfig(
      withoutKey(
        withoutKey(
          withoutKey(validConfig, 'THROTTLE_ENABLED'),
          'THROTTLE_TTL_SECONDS',
        ),
        'THROTTLE_LIMIT',
      ),
    );

    expect(validated.THROTTLE_ENABLED).toBe(true);
    expect(validated.THROTTLE_TTL_SECONDS).toBe(60);
    expect(validated.THROTTLE_LIMIT).toBe(100);
  });

  it('parses throttle variables when provided', () => {
    const validated = validateConfig({
      ...validConfig,
      THROTTLE_ENABLED: 'False',
      THROTTLE_TTL_SECONDS: '30',
      THROTTLE_LIMIT: '10',
    });

    expect(validated.THROTTLE_ENABLED).toBe(false);
    expect(validated.THROTTLE_TTL_SECONDS).toBe(30);
    expect(validated.THROTTLE_LIMIT).toBe(10);
  });

  it('rejects invalid throttle variables', () => {
    expect(() =>
      validateConfig({ ...validConfig, THROTTLE_ENABLED: 'maybe' }),
    ).toThrow('Configuration invalide');

    expect(() =>
      validateConfig({ ...validConfig, THROTTLE_TTL_SECONDS: 'abc' }),
    ).toThrow('Configuration invalide');

    expect(() =>
      validateConfig({ ...validConfig, THROTTLE_LIMIT: '0' }),
    ).toThrow('Configuration invalide');
  });

  it('treats WORKERS_ENABLED as optional and defaults to true', () => {
    const validated = validateConfig(withoutKey(validConfig, 'WORKERS_ENABLED'));

    expect(validated.WORKERS_ENABLED).toBe(true);
  });

  it('parses WORKERS_ENABLED booleans', () => {
    const disabled = validateConfig({
      ...validConfig,
      WORKERS_ENABLED: 'False',
    });
    const enabled = validateConfig({
      ...validConfig,
      WORKERS_ENABLED: 'true',
    });

    expect(disabled.WORKERS_ENABLED).toBe(false);
    expect(enabled.WORKERS_ENABLED).toBe(true);
  });

  it('rejects invalid WORKERS_ENABLED values', () => {
    expect(() =>
      validateConfig({ ...validConfig, WORKERS_ENABLED: 'maybe' }),
    ).toThrow('Configuration invalide');
  });

  it('defaults CloudWatch EMF off with the saas-platform namespace (AWS-12)', () => {
    const validated = validateConfig(validConfig);

    expect(validated.CLOUDWATCH_EMF_ENABLED).toBe(false);
    expect(validated.CLOUDWATCH_METRICS_NAMESPACE).toBe('saas-platform');
  });

  it('parses CloudWatch EMF flags and namespace', () => {
    const validated = validateConfig({
      ...validConfig,
      CLOUDWATCH_EMF_ENABLED: ' TRUE ',
      CLOUDWATCH_METRICS_NAMESPACE: 'saas-test',
    });

    expect(validated.CLOUDWATCH_EMF_ENABLED).toBe(true);
    expect(validated.CLOUDWATCH_METRICS_NAMESPACE).toBe('saas-test');
  });

  it('rejects invalid CloudWatch EMF configuration', () => {
    expect(() =>
      validateConfig({ ...validConfig, CLOUDWATCH_EMF_ENABLED: 'maybe' }),
    ).toThrow('Configuration invalide');
    expect(() =>
      validateConfig({ ...validConfig, CLOUDWATCH_METRICS_NAMESPACE: '' }),
    ).toThrow('Configuration invalide');
  });

  it('applies Mongo/DocumentDB defaults when mongo TLS vars are absent', () => {
    const validated = validateConfig(validConfig);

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
    const validated = validateConfig({
      ...validConfig,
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
    expect(() => validateConfig({ ...validConfig, MONGO_TLS: 'maybe' })).toThrow(
      'Configuration invalide',
    );
    expect(() =>
      validateConfig({ ...validConfig, MONGO_RETRY_WRITES: '1' }),
    ).toThrow('Configuration invalide');
  });

  it('applies Redis defaults when TLS/AUTH variables are absent', () => {
    const validated = validateConfig(validConfig);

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
    const validated = validateConfig({
      ...validConfig,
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
    expect(() => validateConfig({ ...validConfig, REDIS_TLS: 'maybe' })).toThrow(
      'Configuration invalide',
    );
    expect(() =>
      validateConfig({ ...validConfig, REDIS_TLS_REJECT_UNAUTHORIZED: '1' }),
    ).toThrow('Configuration invalide');
    expect(() => validateConfig({ ...validConfig, REDIS_DB: '-1' })).toThrow(
      'Configuration invalide',
    );
    expect(() =>
      validateConfig({ ...validConfig, REDIS_CONNECT_TIMEOUT_MS: '0' }),
    ).toThrow('Configuration invalide');
  });

  it('applies AWS defaults when AWS variables are absent', () => {
    const validated = validateConfig(validConfig);

    expect(validated.AWS_REGION).toBeUndefined();
    expect(validated.AWS_USE_EMULATOR).toBe(false);
    expect(validated.AWS_ENDPOINT_URL).toBeUndefined();
    expect(validated.AWS_CA_BUNDLE).toBeUndefined();
    expect(validated.AWS_SHARED_CREDENTIALS_FILE).toBeUndefined();
    expect(validated.AWS_CONFIG_FILE).toBeUndefined();
    expect(validated.AWS_EC2_METADATA_DISABLED).toBe(false);
    expect(validated.AWS_DISABLE_HOST_PREFIX_INJECTION).toBe(false);
    expect(validated.AWS_S3_BUCKET).toBeUndefined();
    expect(validated.AWS_S3_FORCE_PATH_STYLE).toBe(false);
    expect(validated.AWS_SES_FROM_ADDRESS).toBeUndefined();
    expect(validated.AWS_SES_CONFIGURATION_SET).toBeUndefined();
    expect(validated.AWS_SQS_QUEUE_URL_PREFIX).toBeUndefined();
  });

  it('parses AWS booleans and keeps string fields', () => {
    const validated = validateConfig({
      ...validConfig,
      AWS_REGION: 'eu-west-1',
      AWS_USE_EMULATOR: 'true',
      AWS_ENDPOINT_URL: 'https://127.0.0.1:9297',
      AWS_CA_BUNDLE: '/tmp/ca.pem',
      AWS_SHARED_CREDENTIALS_FILE: '/tmp/credentials',
      AWS_CONFIG_FILE: '/tmp/config',
      AWS_EC2_METADATA_DISABLED: 'true',
      AWS_DISABLE_HOST_PREFIX_INJECTION: 'False',
      AWS_S3_BUCKET: 'my-bucket',
      AWS_S3_FORCE_PATH_STYLE: 'TRUE',
      AWS_SES_FROM_ADDRESS: 'noreply@example.com',
      AWS_SES_CONFIGURATION_SET: 'saas-prod',
      AWS_SQS_QUEUE_URL_PREFIX: 'https://sqs.eu-west-1.amazonaws.com/123',
    });

    expect(validated.AWS_REGION).toBe('eu-west-1');
    expect(validated.AWS_USE_EMULATOR).toBe(true);
    expect(validated.AWS_ENDPOINT_URL).toBe('https://127.0.0.1:9297');
    expect(validated.AWS_CA_BUNDLE).toBe('/tmp/ca.pem');
    expect(validated.AWS_SHARED_CREDENTIALS_FILE).toBe('/tmp/credentials');
    expect(validated.AWS_CONFIG_FILE).toBe('/tmp/config');
    expect(validated.AWS_EC2_METADATA_DISABLED).toBe(true);
    expect(validated.AWS_DISABLE_HOST_PREFIX_INJECTION).toBe(false);
    expect(validated.AWS_S3_BUCKET).toBe('my-bucket');
    expect(validated.AWS_S3_FORCE_PATH_STYLE).toBe(true);
    expect(validated.AWS_SES_FROM_ADDRESS).toBe('noreply@example.com');
    expect(validated.AWS_SES_CONFIGURATION_SET).toBe('saas-prod');
    expect(validated.AWS_SQS_QUEUE_URL_PREFIX).toBe(
      'https://sqs.eu-west-1.amazonaws.com/123',
    );
  });

  it('rejects invalid AWS boolean values', () => {
    expect(() =>
      validateConfig({ ...validConfig, AWS_USE_EMULATOR: 'maybe' }),
    ).toThrow('Configuration invalide');

    expect(() =>
      validateConfig({ ...validConfig, AWS_S3_FORCE_PATH_STYLE: '1' }),
    ).toThrow('Configuration invalide');
  });

  it('treats EMAIL_PROVIDER, SES_FROM and SES_CONFIGURATION_SET as optional', () => {
    const validated = validateConfig(validConfig);

    expect(validated.EMAIL_PROVIDER).toBeUndefined();
    expect(validated.SES_FROM).toBeUndefined();
    expect(validated.SES_CONFIGURATION_SET).toBeUndefined();
  });

  it('normalizes EMAIL_PROVIDER and keeps SES strings', () => {
    const validated = validateConfig({
      ...validConfig,
      EMAIL_PROVIDER: '  SES  ',
      SES_FROM: 'noreply@example.com',
      SES_CONFIGURATION_SET: 'saas-prod',
    });

    expect(validated.EMAIL_PROVIDER).toBe('ses');
    expect(validated.SES_FROM).toBe('noreply@example.com');
    expect(validated.SES_CONFIGURATION_SET).toBe('saas-prod');
  });

  it('treats an empty EMAIL_PROVIDER as absent and rejects unknown providers', () => {
    expect(validateConfig({ ...validConfig, EMAIL_PROVIDER: '   ' }).EMAIL_PROVIDER).toBeUndefined();

    expect(() =>
      validateConfig({ ...validConfig, EMAIL_PROVIDER: 'sendgrid' }),
    ).toThrow('Configuration invalide');
  });

  it('accepts supported TRUST_PROXY shapes', () => {    const validValues = [
      '10',
      'true',
      'false',
      'loopback',
      'uniquelocal',
      '10.0.0.1',
      '10.0.0.0/8',
      '::1',
      '10.0.0.0/8,172.16.0.0/12',
    ];

    for (const value of validValues) {
      expect(() =>
        validateConfig({ ...validConfig, TRUST_PROXY: value }),
      ).not.toThrow();
    }
  });

  it('rejects unbounded or malformed TRUST_PROXY values', () => {
    const invalidValues = [
      '0',
      '11',
      '-1',
      'TRUE',
      'proxy.internal',
      '10.0.0.256',
      '10.0.0.0/33',
      '10.0.0.0/8,',
    ];

    for (const value of invalidValues) {
      expect(() =>
        validateConfig({ ...validConfig, TRUST_PROXY: value }),
      ).toThrow('Configuration invalide');
    }
  });
});
