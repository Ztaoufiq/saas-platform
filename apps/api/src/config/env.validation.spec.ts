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
  };

  function withoutKey(
    source: Record<string, string>,
    key: string,
  ): Record<string, string> {
    const copy = { ...source };
    delete copy[key];
    return copy;
  }

  it('keeps CORS_ORIGINS and WEB_APP_URL so they reach process.env', () => {
    const validated = validateConfig(validConfig);

    expect(validated).toBeInstanceOf(EnvironmentVariables);
    expect(validated.CORS_ORIGINS).toBe('http://localhost:3000');
    expect(validated.WEB_APP_URL).toBe('http://localhost:3000');
  });

  it('treats CORS_ORIGINS and WEB_APP_URL as optional', () => {
    const validated = validateConfig(
      withoutKey(withoutKey(validConfig, 'CORS_ORIGINS'), 'WEB_APP_URL'),
    );

    expect(validated.CORS_ORIGINS).toBeUndefined();
    expect(validated.WEB_APP_URL).toBeUndefined();
  });

  it('throws when a required variable is missing', () => {
    expect(() =>
      validateConfig(withoutKey(validConfig, 'JWT_SECRET')),
    ).toThrow('Configuration invalide');
  });
});
