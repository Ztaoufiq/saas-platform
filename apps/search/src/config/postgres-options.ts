import * as fs from 'node:fs';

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
          `POSTGRES_RO_SSL_CA_PATH points to an empty file: "${normalizedPath}"`,
        );
      }
      return content;
    } catch (error) {
      if (error instanceof Error && error.message.includes('POSTGRES_RO_SSL_CA_PATH')) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `POSTGRES_RO_SSL_CA_PATH could not be read ("${normalizedPath}"): ${reason}`,
        { cause: error },
      );
    }
  }

  const normalizedCa = ca ?? '';
  return normalizedCa.trim().length > 0 ? normalizedCa : undefined;
}

/**
 * Builds TypeORM/Postgres connection options for the search read-only
 * connection. Defaults preserve local dev (SSL off). For RDS, enable SSL and
 * provide the CA bundle path mounted by the platform.
 */
export function buildSearchPostgresConnectionOptions(
  env: NodeJS.ProcessEnv = process.env,
): PostgresConnectionOptions {
  const sslEnabled = parseBoolean(env.POSTGRES_RO_SSL, false);
  const rejectUnauthorized = parseBoolean(
    env.POSTGRES_RO_SSL_REJECT_UNAUTHORIZED,
    true,
  );
  const ca = sslEnabled
    ? readCa(env.POSTGRES_RO_SSL_CA_PATH, env.POSTGRES_RO_SSL_CA)
    : undefined;

  return {
    ssl: sslEnabled
      ? {
          rejectUnauthorized,
          ...(ca ? { ca } : {}),
        }
      : false,
    extra: {
      max: parseInteger(env.POSTGRES_RO_POOL_MAX, 10, 'POSTGRES_RO_POOL_MAX', 1),
      idleTimeoutMillis: parseInteger(
        env.POSTGRES_RO_POOL_IDLE_TIMEOUT_MS,
        30_000,
        'POSTGRES_RO_POOL_IDLE_TIMEOUT_MS',
        0,
      ),
      connectionTimeoutMillis: parseInteger(
        env.POSTGRES_RO_POOL_CONNECTION_TIMEOUT_MS,
        5_000,
        'POSTGRES_RO_POOL_CONNECTION_TIMEOUT_MS',
        0,
      ),
    },
  };
}
