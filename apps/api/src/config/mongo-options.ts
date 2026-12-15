import * as fs from 'node:fs';

export interface MongoConnectionConfig {
  uri: string;
  options: Record<string, unknown>;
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

function readCa(caPath: string | undefined, ca: string | undefined): string | undefined {
  const normalizedPath = normalize(caPath);
  if (normalizedPath.length > 0) {
    try {
      const content = fs.readFileSync(normalizedPath, 'utf8');
      const trimmed = content.trim();
      if (trimmed.length === 0) {
        throw new Error(`MONGO_TLS_CA_PATH points to an empty file: "${normalizedPath}"`);
      }
      return content;
    } catch (error) {
      if (error instanceof Error && error.message.includes('MONGO_TLS_CA_PATH')) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `MONGO_TLS_CA_PATH could not be read ("${normalizedPath}"): ${reason}`,
        { cause: error },
      );
    }
  }

  const normalizedCa = ca ?? '';
  return normalizedCa.trim().length > 0 ? normalizedCa : undefined;
}

/**
 * Builds Mongoose connection options for MongoDB / Amazon DocumentDB.
 *
 * Defaults preserve local development: TLS is disabled and retryWrites defaults
 * to false (safe for local Mongo and REQUIRED for DocumentDB, which does not
 * support retryable writes). When TLS is enabled, rejectUnauthorized defaults
 * to true and an optional CA can be provided as a PEM string or a file path
 * (path wins) — mount the AWS RDS/DocumentDB CA bundle as a file in Kubernetes.
 *
 * The URI is never logged by this helper. Callers must not log it either
 * (it may contain credentials).
 */
export function buildMongoConnectionOptions(
  env: NodeJS.ProcessEnv = process.env,
): MongoConnectionConfig {
  const uri = normalize(env.MONGO_URI) || 'mongodb://localhost:27017/saas';
  const tlsEnabled = parseBoolean(env.MONGO_TLS, false);
  const rejectUnauthorized = parseBoolean(env.MONGO_TLS_REJECT_UNAUTHORIZED, true);
  // Default false: DocumentDB does not support retryWrites=true. Safe for dev/local.
  const retryWrites = parseBoolean(env.MONGO_RETRY_WRITES, false);
  const ca = tlsEnabled ? readCa(env.MONGO_TLS_CA_PATH, env.MONGO_TLS_CA) : undefined;

  const replicaSet = normalize(env.MONGO_REPLICA_SET);
  const readPreference = normalize(env.MONGO_READ_PREFERENCE);
  const directConnectionRaw = normalize(env.MONGO_DIRECT_CONNECTION).toLowerCase();
  const directConnection =
    directConnectionRaw === 'true'
      ? true
      : directConnectionRaw === 'false'
        ? false
        : undefined;

  const options: Record<string, unknown> = {
    retryWrites,
  };

  if (tlsEnabled) {
    options.tls = true;
    options.tlsAllowInvalidCertificates = !rejectUnauthorized;
    // Node/Mongoose driver expects the CA content; rejectUnauthorized is driven
    // by tlsAllowInvalidCertificates + the presence of a trusted CA.
    if (ca) {
      options.ca = ca;
    }
  }

  if (replicaSet.length > 0) {
    options.replicaSet = replicaSet;
  }
  if (readPreference.length > 0) {
    options.readPreference = readPreference;
  }
  if (directConnection !== undefined) {
    options.directConnection = directConnection;
  }

  return { uri, options };
}
