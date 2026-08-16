import { registerAs } from '@nestjs/config';

export const databaseConfig = registerAs('database', () => ({
  postgres: {
    host: process.env.POSTGRES_HOST ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    username: process.env.POSTGRES_USER ?? 'saas',
    password: process.env.POSTGRES_PASSWORD ?? 'saas',
    database: process.env.POSTGRES_DB ?? 'saas',
  },
  mongoUri: process.env.MONGO_URI ?? 'mongodb://localhost:27017/saas',
}));

export const redisConfig = registerAs('redis', () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
}));

export const jwtConfig = registerAs('jwt', () => ({
  secret: process.env.JWT_SECRET ?? '',
  expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
  refreshExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN ?? '7d',
}));

export const oauthConfig = registerAs('oauth', () => ({
  clientId: process.env.OAUTH_CLIENT_ID ?? '',
  clientSecret: process.env.OAUTH_CLIENT_SECRET ?? '',
  authorizationUrl: process.env.OAUTH_AUTHORIZATION_URL ?? '',
  tokenUrl: process.env.OAUTH_TOKEN_URL ?? '',
  userInfoUrl: process.env.OAUTH_USERINFO_URL ?? '',
  redirectUri: process.env.OAUTH_REDIRECT_URI ?? '',
  webAppUrl: process.env.WEB_APP_URL ?? 'http://localhost:3000',
}));

export const corsConfig = registerAs('cors', () => ({
  origins: process.env.CORS_ORIGINS ?? '',
}));
