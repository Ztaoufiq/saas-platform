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
