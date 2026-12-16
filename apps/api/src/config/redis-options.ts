import * as fs from 'node:fs';

export type RedisEnvValue = string | number | boolean | undefined;
export type RedisEnv = Record<string, RedisEnvValue>;
export type RedisConnectionVariant = 'client' | 'bullmq';

export interface RedisConfigReader {
  get(key: string, defaultValue?: RedisEnvValue): RedisEnvValue;
}

export interface RedisTlsOptions {
  rejectUnauthorized: boolean;
  ca?: string;
}

export interface RedisConnectionOptions {
  host: string;
  port: number;
  // Credentials-free endpoint (redis:// or rediss://): never log it with secrets.
  url: string;
  username?: string;
  password?: string;
  db: number;
  tls?: RedisTlsOptions;
  connectTimeoutMs: number;
  maxRetriesPerRequest: number | null;
}

export interface IORedisCompatibleOptions {
  host: string;
  port: number;
  db: number;
  username?: string;
  password?: string;
  tls?: { rejectUnauthorized: boolean; ca?: string };
  connectTimeout: number;
  maxRetriesPerRequest: number | null;
}

export interface NodeRedisCompatibleOptions {
  url: string;
  username?: string;
  password?: string;
  database: number;
  socket:
    | {
        tls: true;
        rejectUnauthorized: boolean;
        ca?: string;
        connectTimeout: number;
      }
    | { tls: false; connectTimeout: number };
}

interface RedisUrlParts {
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  db?: number;
  tls: boolean;
}

function normalize(value: RedisEnvValue): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function parseBoolean(value: RedisEnvValue, defaultValue: boolean): boolean {
  const normalized = normalize(value).toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return defaultValue;
}

function parseInteger(
  value: RedisEnvValue,
  defaultValue: number,
  name: string,
  min: number,
  max?: number,
): number {
  const normalized = normalize(value);
  if (normalized.length === 0) return defaultValue;
  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < min || (max !== undefined && parsed > max)) {
    const bound = max === undefined ? `>= ${min}` : `between ${min} and ${max}`;
    throw new Error(`${name} must be an integer ${bound}, got "${normalized}"`);
  }
  return parsed;
}

function decodeCredential(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error('REDIS_URL credentials are invalid');
  }
}

function parseRedisUrl(value: RedisEnvValue): RedisUrlParts | undefined {
  const raw = normalize(value);
  if (raw.length === 0) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch (error) {
    throw new Error('REDIS_URL is invalid', { cause: error });
  }
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use redis:// or rediss://');
  }

  const port = parsed.port ? Number(parsed.port) : undefined;
  const db = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : undefined;
  if (db !== undefined && (!Number.isInteger(db) || db < 0)) {
    throw new Error('REDIS_URL database index is invalid');
  }

  return {
    host: parsed.hostname
      ? parsed.hostname.replace(/^\[([0-9a-f:]+)\]$/i, '$1')
      : undefined,
    port,
    username: parsed.username ? decodeCredential(parsed.username) : undefined,
    password: parsed.password ? decodeCredential(parsed.password) : undefined,
    db,
    tls: parsed.protocol === 'rediss:',
  };
}

function readCa(caPath: RedisEnvValue, ca: RedisEnvValue): string | undefined {
  const normalizedPath = normalize(caPath);
  if (normalizedPath.length > 0) {
    try {
      const content = fs.readFileSync(normalizedPath, 'utf8');
      if (content.trim().length === 0) {
        throw new Error(`REDIS_TLS_CA_PATH points to an empty file: "${normalizedPath}"`);
      }
      return content;
    } catch (error) {
      if (error instanceof Error && error.message.includes('REDIS_TLS_CA_PATH')) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `REDIS_TLS_CA_PATH could not be read ("${normalizedPath}"): ${reason}`,
        { cause: error },
      );
    }
  }

  const normalizedCa = normalize(ca);
  return normalizedCa.length > 0 ? normalizedCa : undefined;
}

/**
 * Builds framework-free Redis connection settings for the API.
 *
 * Defaults preserve local development: no TLS, no AUTH, redis://localhost:6379.
 * `REDIS_URL` (redis:// or rediss://) supplies host/port/credentials/db and TLS
 * defaults; explicit component variables take precedence. The returned `url`
 * never contains credentials: the token stays in the separate `password` field.
 *
 * BullMQ connections MUST use the `bullmq` variant (`maxRetriesPerRequest: null`)
 * because workers block on commands; cache/health use the finite `client`
 * variant instead.
 */
export function buildRedisOptions(
  env: RedisEnv = process.env,
  variant: RedisConnectionVariant = 'client',
): RedisConnectionOptions {
  const fromUrl = parseRedisUrl(env.REDIS_URL);

  const host = normalize(env.REDIS_HOST) || fromUrl?.host || 'localhost';
  const portRaw = normalize(env.REDIS_PORT) ? env.REDIS_PORT : fromUrl?.port;
  const dbRaw = normalize(env.REDIS_DB) ? env.REDIS_DB : fromUrl?.db;
  const usernameRaw = normalize(env.REDIS_USERNAME) || fromUrl?.username || '';
  const passwordRaw = normalize(env.REDIS_PASSWORD) || fromUrl?.password || '';

  const port = parseInteger(portRaw, 6379, 'REDIS_PORT', 1, 65535);
  const db = parseInteger(dbRaw, 0, 'REDIS_DB', 0);
  const tlsEnabled = parseBoolean(env.REDIS_TLS, fromUrl?.tls ?? false);
  const rejectUnauthorized = parseBoolean(env.REDIS_TLS_REJECT_UNAUTHORIZED, true);
  const ca = tlsEnabled ? readCa(env.REDIS_TLS_CA_PATH, env.REDIS_TLS_CA) : undefined;
  const connectTimeoutMs = parseInteger(
    env.REDIS_CONNECT_TIMEOUT_MS,
    2_000,
    'REDIS_CONNECT_TIMEOUT_MS',
    1,
  );
  const maxRetriesPerRequest =
    variant === 'bullmq'
      ? null
      : parseInteger(env.REDIS_MAX_RETRIES_PER_REQUEST, 3, 'REDIS_MAX_RETRIES_PER_REQUEST', 0);

  return {
    host,
    port,
    url: `${tlsEnabled ? 'rediss' : 'redis'}://${host}:${port}`,
    ...(usernameRaw ? { username: usernameRaw } : {}),
    ...(passwordRaw ? { password: passwordRaw } : {}),
    db,
    ...(tlsEnabled
      ? { tls: { rejectUnauthorized, ...(ca ? { ca } : {}) } }
      : {}),
    connectTimeoutMs,
    maxRetriesPerRequest,
  };
}

/**
 * Maps the NestJS `redis.*` config namespace onto the env-based builder so
 * every adapter uses the same resolved connection settings.
 */
export function buildRedisOptionsFromConfig(
  config: RedisConfigReader,
  variant: RedisConnectionVariant = 'client',
): RedisConnectionOptions {
  return buildRedisOptions(
    {
      REDIS_URL: config.get('redis.url', ''),
      REDIS_HOST: config.get('redis.host', 'localhost'),
      REDIS_PORT: config.get('redis.port', 6379),
      REDIS_USERNAME: config.get('redis.username', ''),
      REDIS_PASSWORD: config.get('redis.password', ''),
      REDIS_TLS: config.get('redis.tls', false),
      REDIS_TLS_REJECT_UNAUTHORIZED: config.get('redis.tlsRejectUnauthorized', true),
      REDIS_TLS_CA_PATH: config.get('redis.tlsCaPath', ''),
      REDIS_TLS_CA: config.get('redis.tlsCa', ''),
      REDIS_DB: config.get('redis.db', 0),
      REDIS_CONNECT_TIMEOUT_MS: config.get('redis.connectTimeoutMs', 2_000),
      REDIS_MAX_RETRIES_PER_REQUEST: config.get('redis.maxRetriesPerRequest', 3),
    },
    variant,
  );
}

/** Options for ioredis (health check + BullMQ, which uses ioredis internally). */
export function toIORedisOptions(
  options: RedisConnectionOptions,
): IORedisCompatibleOptions {
  return {
    host: options.host,
    port: options.port,
    db: options.db,
    ...(options.username ? { username: options.username } : {}),
    ...(options.password ? { password: options.password } : {}),
    ...(options.tls
      ? {
          tls: {
            rejectUnauthorized: options.tls.rejectUnauthorized,
            ...(options.tls.ca ? { ca: options.tls.ca } : {}),
          },
        }
      : {}),
    connectTimeout: options.connectTimeoutMs,
    maxRetriesPerRequest: options.maxRetriesPerRequest,
  };
}

/**
 * Options for the node-redis client used by @keyv/redis v5. The URL is
 * credentials-free; AUTH is passed as separate options so it cannot be logged
 * by accident. node-redis expects `socket.tls` as a boolean (unlike ioredis).
 */
export function toNodeRedisClientOptions(
  options: RedisConnectionOptions,
): NodeRedisCompatibleOptions {
  return {
    url: options.url,
    ...(options.username ? { username: options.username } : {}),
    ...(options.password ? { password: options.password } : {}),
    database: options.db,
    socket: options.tls
      ? {
          tls: true,
          rejectUnauthorized: options.tls.rejectUnauthorized,
          ...(options.tls.ca ? { ca: options.tls.ca } : {}),
          connectTimeout: options.connectTimeoutMs,
        }
      : { tls: false, connectTimeout: options.connectTimeoutMs },
  };
}
