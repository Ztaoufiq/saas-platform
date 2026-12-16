import { ConfigService } from '@nestjs/config';
import { registerAs } from '@nestjs/config';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { normalizeEmailProvider } from './email-provider';

export const databaseConfig = registerAs('database', () => ({
  postgres: {
    host: process.env.POSTGRES_HOST ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    username: process.env.POSTGRES_USER ?? 'saas',
    password: process.env.POSTGRES_PASSWORD ?? 'saas',
    database: process.env.POSTGRES_DB ?? 'saas',
    ssl: (process.env.POSTGRES_SSL ?? 'false').trim().toLowerCase() === 'true',
    sslRejectUnauthorized:
      (process.env.POSTGRES_SSL_REJECT_UNAUTHORIZED ?? 'true').trim().toLowerCase() !== 'false',
    sslCa: process.env.POSTGRES_SSL_CA ?? '',
    sslCaPath: process.env.POSTGRES_SSL_CA_PATH ?? '',
    poolMax: Number(process.env.POSTGRES_POOL_MAX ?? 10),
    poolIdleTimeoutMs: Number(process.env.POSTGRES_POOL_IDLE_TIMEOUT_MS ?? 30_000),
    poolConnectionTimeoutMs: Number(process.env.POSTGRES_POOL_CONNECTION_TIMEOUT_MS ?? 5_000),
  },
  mongoUri: process.env.MONGO_URI ?? 'mongodb://localhost:27017/saas',
  mongo: {
    tls: (process.env.MONGO_TLS ?? 'false').trim().toLowerCase() === 'true',
    tlsRejectUnauthorized:
      (process.env.MONGO_TLS_REJECT_UNAUTHORIZED ?? 'true').trim().toLowerCase() !== 'false',
    tlsCa: process.env.MONGO_TLS_CA ?? '',
    tlsCaPath: process.env.MONGO_TLS_CA_PATH ?? '',
    // DocumentDB does not support retryWrites=true; default false is safe everywhere.
    retryWrites: (process.env.MONGO_RETRY_WRITES ?? 'false').trim().toLowerCase() === 'true',
    replicaSet: process.env.MONGO_REPLICA_SET ?? '',
    readPreference: process.env.MONGO_READ_PREFERENCE ?? '',
    directConnection: (process.env.MONGO_DIRECT_CONNECTION ?? '').trim().toLowerCase(),
  },
}));

export const redisConfig = registerAs('redis', () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  // ElastiCache Redis (AWS-10): rediss:// + AUTH token + TLS CA are opt-in,
  // local development keeps redis://localhost:6379 with no credentials.
  url: process.env.REDIS_URL ?? '',
  username: process.env.REDIS_USERNAME ?? '',
  password: process.env.REDIS_PASSWORD ?? '',
  tls: (process.env.REDIS_TLS ?? 'false').trim().toLowerCase() === 'true',
  tlsRejectUnauthorized:
    (process.env.REDIS_TLS_REJECT_UNAUTHORIZED ?? 'true').trim().toLowerCase() !== 'false',
  tlsCa: process.env.REDIS_TLS_CA ?? '',
  tlsCaPath: process.env.REDIS_TLS_CA_PATH ?? '',
  db: Number(process.env.REDIS_DB ?? 0),
  connectTimeoutMs: Number(process.env.REDIS_CONNECT_TIMEOUT_MS ?? 2_000),
  maxRetriesPerRequest: Number(process.env.REDIS_MAX_RETRIES_PER_REQUEST ?? 3),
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

export const throttleConfig = registerAs('throttle', () => ({
  // @nestjs/throttler v6 expects ttl in MILLISECONDS (its own seconds()
  // helper multiplies by 1000); the env var stays in seconds for readability
  // and is converted here.
  //
  // THROTTLE_ENABLED=false is FORBIDDEN in production/staging:
  // assertThrottleEnabledInStrictEnv() throws at bootstrap in those
  // environments (kill-switch reserved for development/test).
  enabled: (process.env.THROTTLE_ENABLED ?? 'true') !== 'false',
  ttlMs: Number(process.env.THROTTLE_TTL_SECONDS ?? 60) * 1000,
  limit: Number(process.env.THROTTLE_LIMIT ?? 100),
}));

function readTrimmed(value: string | undefined): string {
  return (value ?? '').trim();
}

export const emailConfig = registerAs('email', () => {
  // New SES_FROM/SES_CONFIGURATION_SET win; the legacy AWS_SES_* names stay
  // supported so existing deployments keep working across the AWS-5 rollout.
  const sesFromAddress = readTrimmed(
    process.env.SES_FROM ?? process.env.AWS_SES_FROM_ADDRESS,
  );
  const smtpFrom = readTrimmed(process.env.SMTP_FROM);

  return {
    // Undefined in dev/test keeps the legacy SMTP_HOST-based fallback.
    provider: normalizeEmailProvider(process.env.EMAIL_PROVIDER),
    from: sesFromAddress || smtpFrom || 'noreply@saas.local',
    ses: {
      fromAddress: sesFromAddress,
      configurationSet: readTrimmed(
        process.env.SES_CONFIGURATION_SET ??
          process.env.AWS_SES_CONFIGURATION_SET,
      ),
    },
    smtp: {
      host: process.env.SMTP_HOST ?? '',
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: (process.env.SMTP_SECURE ?? 'false') === 'true',
      user: process.env.SMTP_USER ?? '',
      pass: process.env.SMTP_PASS ?? '',
    },
  };
});

export const monitoringConfig = registerAs('monitoring', () => ({
  enabled: (process.env.PROMETHEUS_ENABLED ?? 'true') !== 'false',
  path: process.env.PROMETHEUS_PATH ?? '/metrics',
}));

export const logConfig = registerAs('log', () => ({
  level: process.env.LOG_LEVEL ?? 'info',
  format:
    process.env.LOG_FORMAT ??
    (process.env.NODE_ENV === 'production' ? 'json' : 'pretty'),
}));

export const stripeConfig = registerAs('stripe', () => ({
  secretKey: process.env.STRIPE_SECRET_KEY ?? '',
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
}));

export const n8nConfig = registerAs('n8n', () => ({
  baseUrl: process.env.N8N_BASE_URL ?? '',
  webhookSecret: process.env.N8N_WEBHOOK_SECRET ?? '',
}));

// Splits a comma-separated env value into a trimmed list of non-empty entries.
// Returns an empty array when the variable is absent.
export function parseEnvList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export const platformAdminConfig = registerAs('platformAdmin', () => ({
  emails: parseEnvList(process.env.PLATFORM_ADMIN_EMAILS),
}));

export const workersConfig = registerAs('workers', () => ({
  // WORKERS_ENABLED=false moves audit/email consumption to the dedicated
  // worker process (npm run start:worker); the HTTP API keeps enqueuing.
  enabled: (process.env.WORKERS_ENABLED ?? 'true') !== 'false',
}));

export { awsConfig } from './aws-config';

// Maps the throttle config to the throttler module options. Shared by
// AppModule and behavioral tests so the wiring is defined in one place.
export function buildThrottlerOptions(
  config: ConfigService,
): ThrottlerModuleOptions {
  const enabled = config.get<boolean>('throttle.enabled', true);
  const ttlMs = config.get<number>('throttle.ttlMs', 60_000);
  const limit = config.get<number>('throttle.limit', 100);

  // With an empty throttlers array the global guard becomes a no-op:
  // canActivate() iterates over zero throttlers and always allows, so
  // THROTTLE_ENABLED=false fully disables rate limiting. This kill-switch is
  // intended for development/test only and must NEVER be used in
  // production/staging (assertThrottleEnabledInStrictEnv rejects it at
  // bootstrap).
  return {
    throttlers: enabled ? [{ ttl: ttlMs, limit }] : [],
  };
}
