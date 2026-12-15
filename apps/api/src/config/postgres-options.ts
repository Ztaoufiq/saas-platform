import * as fs from 'node:fs';

export interface PostgresSslConfig {
  ssl: boolean;
  rejectUnauthorized: boolean;
  caPath?: string;
  ca?: string;
}

export interface PostgresPoolConfig {
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

export interface PostgresConnectionOptions {
  ssl: boolean | { rejectUnauthorized: boolean; ca?: string };
  extra: {
    max: number;
    idleTimeoutMillis: number;
    connectionTimeoutMillis: number;
  };
}

function normalize(value: string | undefined): string {
  return (value ?? '').trim();
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  const normalized = normalize(value).toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return defaultValue;
}

function parseInteger(
  value: string | undefined,
  defaultValue: number,
  name: string,
  min: number,
): number {
  const normalized = normalize(value);
  if (normalized.length === 0) {
    return defaultValue;
  }
  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new Error(`${name} must be an integer >= ${min}, got "${normalized}"`);
  }
  return parsed;
}

function readCa(caPath: string | undefined, ca: string | undefined): string | undefined {
  const normalizedPath = normalize(caPath);
  if (normalizedPath.length > 0) {
    try {
      const content = fs.readFileSync(normalizedPath, 'utf8');
      const trimmed = content.trim();
      if (trimmed.length === 0) {
        throw new Error(
          `POSTGRES_SSL_CA_PATH points to an empty file: "${normalizedPath}"`,
        );
      }
      return content;
    } catch (error) {
      if (error instanceof Error && error.message.includes('POSTGRES_SSL_CA_PATH')) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `POSTGRES_SSL_CA_PATH could not be read ("${normalizedPath}"): ${reason}`,
        { cause: error },
      );
    }
  }

  const normalizedCa = ca ?? '';
  return normalizedCa.trim().length > 0 ? normalizedCa : undefined;
}

/**
 * Builds TypeORM/Postgres connection options for TLS and pool limits.
 *
 * Defaults preserve local development: SSL is disabled and pool limits are
 * conservative. When SSL is enabled, rejectUnauthorized defaults to true and
 * an optional CA can be provided as a PEM string or a file path (path wins),
 * which supports mounting the AWS RDS CA bundle as a file in Kubernetes.
 */
export function buildPostgresConnectionOptions(
  env: NodeJS.ProcessEnv = process.env,
): PostgresConnectionOptions {
  const sslEnabled = parseBoolean(env.POSTGRES_SSL, false);
  const rejectUnauthorized = parseBoolean(
    env.POSTGRES_SSL_REJECT_UNAUTHORIZED,
    true,
  );
  const ca = sslEnabled
    ? readCa(env.POSTGRES_SSL_CA_PATH, env.POSTGRES_SSL_CA)
    : undefined;

  const max = parseInteger(env.POSTGRES_POOL_MAX, 10, 'POSTGRES_POOL_MAX', 1);
  const idleTimeoutMillis = parseInteger(
    env.POSTGRES_POOL_IDLE_TIMEOUT_MS,
    30_000,
    'POSTGRES_POOL_IDLE_TIMEOUT_MS',
    0,
  );
  const connectionTimeoutMillis = parseInteger(
    env.POSTGRES_POOL_CONNECTION_TIMEOUT_MS,
    5_000,
    'POSTGRES_POOL_CONNECTION_TIMEOUT_MS',
    0,
  );

  return {
    ssl: sslEnabled
      ? {
          rejectUnauthorized,
          ...(ca ? { ca } : {}),
        }
      : false,
    extra: {
      max,
      idleTimeoutMillis,
      connectionTimeoutMillis,
    },
  };
}
