import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import { EmailProvider } from './email-provider';
import { IsValidTrustProxy } from './trust-proxy';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
  Staging = 'staging',
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @Transform(({ value }) => Number(value))
  PORT: number = 3001;

  @IsString()
  API_PREFIX: string = 'api';

  @IsString()
  API_VERSION: string = 'v1';

  @IsString()
  POSTGRES_HOST: string = 'localhost';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  POSTGRES_PORT: number = 5432;

  @IsString()
  POSTGRES_USER: string = 'saas';

  @IsString()
  POSTGRES_PASSWORD: string = 'saas';

  @IsString()
  POSTGRES_DB: string = 'saas';

  // PostgreSQL TLS/pool (RDS-compatible). SSL is off by default to preserve
  // local development; in production RDS should be used with SSL enabled and a
  // CA bundle (POSTGRES_SSL_CA_PATH) mounted by the platform/Helm.
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  POSTGRES_SSL: boolean = false;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  POSTGRES_SSL_REJECT_UNAUTHORIZED: boolean = true;

  @IsOptional()
  @IsString()
  POSTGRES_SSL_CA?: string;

  @IsOptional()
  @IsString()
  POSTGRES_SSL_CA_PATH?: string;

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  POSTGRES_POOL_MAX: number = 10;

  @IsNumber()
  @Min(0)
  @Transform(({ value }) => Number(value))
  POSTGRES_POOL_IDLE_TIMEOUT_MS: number = 30_000;

  @IsNumber()
  @Min(0)
  @Transform(({ value }) => Number(value))
  POSTGRES_POOL_CONNECTION_TIMEOUT_MS: number = 5_000;

  @IsString()
  MONGO_URI: string = 'mongodb://localhost:27017/saas';

  // MongoDB / DocumentDB TLS & topology. Defaults preserve local dev (TLS off,
  // retryWrites false). For DocumentDB: MONGO_TLS=true, provide a CA bundle
  // (MONGO_TLS_CA_PATH), keep MONGO_RETRY_WRITES=false, set MONGO_REPLICA_SET=rs0.
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  MONGO_TLS: boolean = false;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  MONGO_TLS_REJECT_UNAUTHORIZED: boolean = true;

  @IsOptional()
  @IsString()
  MONGO_TLS_CA?: string;

  @IsOptional()
  @IsString()
  MONGO_TLS_CA_PATH?: string;

  // Default false: DocumentDB does not support retryWrites=true.
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  MONGO_RETRY_WRITES: boolean = false;

  @IsOptional()
  @IsString()
  MONGO_REPLICA_SET?: string;

  @IsOptional()
  @IsString()
  MONGO_READ_PREFERENCE?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  MONGO_DIRECT_CONNECTION?: boolean;

  @IsString()
  REDIS_HOST: string = 'localhost';

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  REDIS_PORT: number = 6379;

  // Redis / ElastiCache (AWS-10). Defaults preserve local development
  // (redis://localhost:6379, no AUTH, no TLS). REDIS_URL (rediss:// with an
  // embedded AUTH token) supplies defaults; component variables win. The
  // helper in config/redis-options.ts never logs the token-bearing URL.
  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  @IsOptional()
  @IsString()
  REDIS_USERNAME?: string;

  @IsOptional()
  @IsString()
  REDIS_PASSWORD?: string;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  REDIS_TLS: boolean = false;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  REDIS_TLS_REJECT_UNAUTHORIZED: boolean = true;

  @IsOptional()
  @IsString()
  REDIS_TLS_CA?: string;

  @IsOptional()
  @IsString()
  REDIS_TLS_CA_PATH?: string;

  @IsNumber()
  @Min(0)
  @Transform(({ value }) => Number(value))
  REDIS_DB: number = 0;

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  REDIS_CONNECT_TIMEOUT_MS: number = 2_000;

  @IsNumber()
  @Min(0)
  @Transform(({ value }) => Number(value))
  REDIS_MAX_RETRIES_PER_REQUEST: number = 3;

  @IsNotEmpty()
  @IsString()
  @MinLength(16)
  JWT_SECRET: string;

  @IsString()
  JWT_EXPIRES_IN: string = '15m';

  @IsString()
  REFRESH_TOKEN_EXPIRES_IN: string = '7d';

  @IsOptional()
  @IsString()
  OAUTH_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  OAUTH_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  OAUTH_AUTHORIZATION_URL?: string;

  @IsOptional()
  @IsString()
  OAUTH_TOKEN_URL?: string;

  @IsOptional()
  @IsString()
  OAUTH_USERINFO_URL?: string;

  @IsOptional()
  @IsString()
  OAUTH_REDIRECT_URI?: string;

  // Web application URL: must be validated so it reaches process.env
  // (used by oauth.webAppUrl and the CORS bootstrap).
  @IsOptional()
  @IsString()
  WEB_APP_URL?: string;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  // Comma-separated allowlist of platform admin emails. Grants access to
  // platform-wide endpoints such as GET /analytics/overview. This is a
  // dedicated PLATFORM role: tenant owner/admin roles are scoped to a single
  // tenant and must never grant cross-tenant (platform) visibility. When
  // omitted or empty, NO email is authorized and the endpoints fail closed.
  @IsOptional()
  @IsString()
  PLATFORM_ADMIN_EMAILS?: string;

  // Express "trust proxy" setting: required behind ALB/nginx so req.ip is the
  // real client IP (otherwise every client shares the proxy's rate-limit
  // bucket). Accepted shapes are enforced by IsValidTrustProxy; parseTrustProxy()
  // normalizes them at bootstrap. Unset for local development.
  @IsOptional()
  @IsValidTrustProxy()
  TRUST_PROXY?: string;

  // Rate limiting (@nestjs/throttler). THROTTLE_ENABLED accepts "true"/"false"
  // (case-insensitive); any other value fails the @IsBoolean check below.
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  THROTTLE_ENABLED: boolean = true;

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  THROTTLE_TTL_SECONDS: number = 60;

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  THROTTLE_LIMIT: number = 100;

  // Workers — when false, audit/email queue consumers are disabled inside the
  // HTTP API (the dedicated worker process, `npm run start:worker`, handles
  // them instead). Default true keeps the current monolith behavior.
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  WORKERS_ENABLED: boolean = true;

  // Observabilité CloudWatch EMF (AWS-12). Défaut false : aucun impact dev local.
  // L'API émet des métriques EMF sur stdout (ingérées par l'agent CW) quand activé.
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  CLOUDWATCH_EMF_ENABLED: boolean = false;

  @IsString()
  @IsNotEmpty()
  CLOUDWATCH_METRICS_NAMESPACE: string = 'saas-platform';

  // Email provider selection. Optional in development/test (legacy fallback:
  // SMTP_HOST => smtp, otherwise logger). In production/staging EMAIL_PROVIDER
  // must explicitly be "ses" (enforced by assertEmailConfigSafeInStrictEnv).
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const normalized = value.trim().toLowerCase();
    return normalized.length > 0 ? normalized : undefined;
  })
  @IsEnum(EmailProvider)
  EMAIL_PROVIDER?: EmailProvider;

  // SES v2 sender address (verified identity in production). The legacy
  // AWS_SES_FROM_ADDRESS is still honored by emailConfig as a fallback.
  @IsOptional()
  @IsString()
  SES_FROM?: string;

  @IsOptional()
  @IsString()
  SES_CONFIGURATION_SET?: string;

  // Email (SMTP) — optional; if SMTP_HOST is empty the stub sender (logger) is used
  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => Number(value))
  SMTP_PORT?: number;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  SMTP_SECURE?: boolean;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASS?: string;

  @IsOptional()
  @IsString()
  SMTP_FROM?: string;

  @IsOptional()
  @IsString()
  LOG_LEVEL?: string;

  @IsOptional()
  @IsString()
  LOG_FORMAT?: string;

  @IsOptional()
  @IsString()
  PROMETHEUS_ENABLED?: string;

  @IsOptional()
  @IsString()
  PROMETHEUS_PATH?: string;

  // AWS platform (emulator interdit en production/staging, fail-fast au bootstrap).
  // Credentials via la chaîne SDK/IRSA ; jamais de clés en dur dans le code.
  // Source d'autorité des valeurs effectives : le namespace `aws.*` (aws-config.ts
  // / buildAwsConfig). Cette classe ne fait que valider/whitelister les variables
  // brutes (les défauts ci-dessous ne constituent pas la config runtime effective).
  @IsOptional()
  @IsString()
  AWS_REGION?: string;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  AWS_USE_EMULATOR: boolean = false;

  @IsOptional()
  @IsString()
  AWS_ENDPOINT_URL?: string;

  @IsOptional()
  @IsString()
  AWS_CA_BUNDLE?: string;

  @IsOptional()
  @IsString()
  AWS_SHARED_CREDENTIALS_FILE?: string;

  @IsOptional()
  @IsString()
  AWS_CONFIG_FILE?: string;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  AWS_EC2_METADATA_DISABLED: boolean = false;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  AWS_DISABLE_HOST_PREFIX_INJECTION: boolean = false;

  @IsOptional()
  @IsString()
  AWS_S3_BUCKET?: string;

  @IsBoolean()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return value;
  })
  AWS_S3_FORCE_PATH_STYLE: boolean = false;

  @IsOptional()
  @IsString()
  AWS_SES_FROM_ADDRESS?: string;

  @IsOptional()
  @IsString()
  AWS_SES_CONFIGURATION_SET?: string;

  @IsOptional()
  @IsString()
  AWS_SQS_QUEUE_URL_PREFIX?: string;

  // Stripe (payment gateway) — optional; if not configured, mock adapter is used
  @IsOptional()
  @IsString()
  STRIPE_SECRET_KEY?: string;

  @IsOptional()
  @IsString()
  STRIPE_WEBHOOK_SECRET?: string;

  // n8n (workflow automation) — optional; if not configured, gateway is inactive
  @IsOptional()
  @IsString()
  N8N_BASE_URL?: string;

  @IsOptional()
  @IsString()
  N8N_WEBHOOK_SECRET?: string;

  // Outbox relay — optional; sensible defaults in the relay processor.
  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  OUTBOX_BATCH_SIZE: number = 50;

  @IsNumber()
  @Min(100)
  @Transform(({ value }) => Number(value))
  OUTBOX_POLL_INTERVAL_MS: number = 5000;

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  OUTBOX_MAX_ATTEMPTS: number = 5;
}

export function validateConfig(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
  });

  if (errors.length > 0) {
    throw new Error(`Configuration invalide : ${errors.toString()}`);
  }

  return validated;
}
