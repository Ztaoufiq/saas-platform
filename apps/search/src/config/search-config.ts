import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import { IsValidTrustProxy } from './trust-proxy';

export const DEFAULT_REINDEX_INTERVAL_MS = 300_000;
export const DEFAULT_REINDEX_BATCH_SIZE = 50;

/**
 * Validated environment for the search service (worker + HTTP API).
 *
 * The search worker is a READ-ONLY consumer: it reads source rows from the
 * PostgreSQL `search_reader` role and the Mongo dedup collection, and writes
 * exclusively to Elasticsearch. This validation is only about shape; the
 * read-only guarantee is enforced by the database role, never by this code.
 *
 * The HTTP API (SRCH-6) additionally needs the shared JWT secret to verify
 * access tokens and the throttler settings — all optional here because the
 * worker process does not need them.
 */
export class SearchEnvironmentVariables {
  @IsString()
  NODE_ENV: string = 'development';

  // 3003 in the local stack: port 3002 is published by Grafana.
  @IsNumber()
  @Transform(({ value }) => Number(value))
  PORT: number = 3003;

  @IsOptional()
  @IsString()
  API_PREFIX?: string;

  @IsOptional()
  @IsString()
  API_VERSION?: string;

  // Shared with the API (`JWT_SECRET`) to verify HS256-signed access tokens in
  // the HTTP guards. Fail-closed: an empty/absent value rejects every request.
  // Enforced to be at least 16 characters (API security rule) when present.
  @IsOptional()
  @IsString()
  @MinLength(16)
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim().length === 0 ? undefined : value,
  )
  JWT_SECRET?: string;

  // Rate limiting (@nestjs/throttler) — mirrors the API conventions.
  // THROTTLE_ENABLED accepts "true"/"false" (case-insensitive).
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

  // Comma-separated allowlist for CORS (`credentials: true`).
  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  // Proxy hops count for `app.set('trust proxy', ...)` — must reflect the
  // real topology (ALB = 1) to avoid X-Forwarded-For spoofing of the limiter.
  @IsOptional()
  @IsValidTrustProxy()
  TRUST_PROXY?: string;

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

  @IsString()
  MONGO_URI: string = 'mongodb://localhost:27017/search';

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
  ELASTICSEARCH_URL: string = 'http://localhost:9200';

  @IsOptional()
  @IsString()
  ELASTICSEARCH_USER?: string;

  @IsOptional()
  @IsString()
  ELASTICSEARCH_PASS?: string;

  @IsString()
  ELASTICSEARCH_INDEX: string = 'search_documents';

  @IsNumber()
  @Min(100)
  @Transform(({ value }) => Number(value))
  ELASTICSEARCH_REQUEST_TIMEOUT_MS: number = 30_000;

  // Read-only PostgreSQL replica credentials (role `search_reader`): the
  // enricher ONLY reads source rows used to build indexed documents.
  @IsString()
  POSTGRES_RO_HOST: string = 'localhost';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  POSTGRES_RO_PORT: number = 5432;

  @IsString()
  POSTGRES_RO_USER: string = 'search_reader';

  @IsString()
  POSTGRES_RO_PASSWORD: string = 'search_reader';

  @IsString()
  POSTGRES_RO_DB: string = 'saas';

  // PostgreSQL TLS/pool for the READ-ONLY search connection (RDS-compatible).
  // SSL is off by default to preserve local dev.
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
  POSTGRES_RO_SSL: boolean = false;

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
  POSTGRES_RO_SSL_REJECT_UNAUTHORIZED: boolean = true;

  @IsOptional()
  @IsString()
  POSTGRES_RO_SSL_CA?: string;

  @IsOptional()
  @IsString()
  POSTGRES_RO_SSL_CA_PATH?: string;

  @IsNumber()
  @Min(1)
  @Transform(({ value }) => Number(value))
  POSTGRES_RO_POOL_MAX: number = 10;

  @IsNumber()
  @Min(0)
  @Transform(({ value }) => Number(value))
  POSTGRES_RO_POOL_IDLE_TIMEOUT_MS: number = 30_000;

  @IsNumber()
  @Min(0)
  @Transform(({ value }) => Number(value))
  POSTGRES_RO_POOL_CONNECTION_TIMEOUT_MS: number = 5_000;

  // Dedup marker TTL (seconds): bounds the crash-window between checkAndMark
  // and the successful Elasticsearch upsert. Default 7 days.
  @IsNumber()
  @Min(60)
  @Transform(({ value }) => Number(value))
  SEARCH_DEDUP_TTL_SECONDS: number = 604_800;

  // Interval of the `search-reconcile` BullMQ job scheduler (SRCH-8): it
  // enqueues a tick every interval, covering best-effort fan-out gaps (search
  // event dropped while the outbox was already marked PROCESSED). Default 5
  // minutes.
  @IsInt()
  @Min(1000)
  @Transform(({ value }) => Number(value))
  SEARCH_REINDEX_INTERVAL_MS: number = DEFAULT_REINDEX_INTERVAL_MS;

  // Page size used by the reconciler to walk every source document of a tenant
  // (it paginates until `hasMore` is false, so this is not a per-tick cap).
  @IsInt()
  @Min(1)
  @Transform(({ value }) => Number(value))
  SEARCH_REINDEX_BATCH_SIZE: number = DEFAULT_REINDEX_BATCH_SIZE;

  @IsOptional()
  @IsString()
  LOG_LEVEL?: string;

  @IsOptional()
  @IsString()
  LOG_FORMAT?: string;

  // AWS platform (emulator interdit en production/staging, fail-fast au bootstrap).
  // Credentials via la chaîne SDK/IRSA ; jamais de clés en dur dans le code.
  // Source d'autorité des valeurs effectives : le namespace `aws.*` (aws-config.ts
  // / buildSearchAwsConfig). Cette classe ne fait que valider/whitelister les
  // variables brutes (les défauts ci-dessous ne constituent pas la config runtime
  // effective).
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

  // --- OpenSearch / Elasticsearch TLS & index settings (AWS-11) ---
  @IsOptional()
  @IsString()
  ELASTICSEARCH_TLS_CA?: string;

  @IsOptional()
  @IsString()
  ELASTICSEARCH_TLS_CA_PATH?: string;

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
  ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED: boolean = true;

  @IsInt()
  @Min(1)
  @Transform(({ value }) => Number(value))
  ELASTICSEARCH_INDEX_SHARDS: number = 1;

  @IsInt()
  @Min(0)
  @Transform(({ value }) => Number(value))
  ELASTICSEARCH_INDEX_REPLICAS: number = 1;

  @IsString()
  @Matches(/^(-1|\d+(ms|s|m|h|d))$/, {
    message:
      'ELASTICSEARCH_INDEX_REFRESH_INTERVAL must be -1 or a duration like 1s, 500ms, 1m, 1h, 1d',
  })
  ELASTICSEARCH_INDEX_REFRESH_INTERVAL: string = '1s';

  // OpenSearch ISM (optional). Disabled by default to keep local ES without plugin.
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
  ELASTICSEARCH_ISM_ENABLED: boolean = false;

  @IsInt()
  @Min(1)
  @Transform(({ value }) => Number(value))
  ELASTICSEARCH_ISM_RETENTION_DAYS: number = 365;
}

export function validateSearchConfig(
  config: Record<string, unknown>,
): SearchEnvironmentVariables {
  const validated = plainToInstance(SearchEnvironmentVariables, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
  });

  if (errors.length > 0) {
    throw new Error(`Invalid search configuration: ${errors.toString()}`);
  }

  return validated;
}