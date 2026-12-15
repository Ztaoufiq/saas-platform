import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildPostgresConnectionOptions } from './postgres-options';

describe('buildPostgresConnectionOptions', () => {
  it('defaults to SSL disabled and conservative pool limits (local dev)', () => {
    const options = buildPostgresConnectionOptions({} as NodeJS.ProcessEnv);

    expect(options.ssl).toBe(false);
    expect(options.extra).toEqual({
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  });

  it('enables SSL with rejectUnauthorized true by default', () => {
    const options = buildPostgresConnectionOptions({
      POSTGRES_SSL: 'true',
    } as NodeJS.ProcessEnv);

    expect(options.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('supports inline CA and rejectUnauthorized override', () => {
    const options = buildPostgresConnectionOptions({
      POSTGRES_SSL: 'true',
      POSTGRES_SSL_REJECT_UNAUTHORIZED: 'false',
      POSTGRES_SSL_CA: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----',
    } as NodeJS.ProcessEnv);

    expect(options.ssl).toEqual({
      rejectUnauthorized: false,
      ca: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----',
    });
  });

  it('reads CA from POSTGRES_SSL_CA_PATH (RDS bundle mounted as file)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-ca-'));
    const caPath = path.join(dir, 'rds-ca.pem');
    fs.writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nRDS\n-----END CERTIFICATE-----\n');

    const options = buildPostgresConnectionOptions({
      POSTGRES_SSL: 'true',
      POSTGRES_SSL_CA_PATH: caPath,
      POSTGRES_SSL_CA: 'ignored-when-path-set',
    } as NodeJS.ProcessEnv);

    expect(options.ssl).toEqual({
      rejectUnauthorized: true,
      ca: '-----BEGIN CERTIFICATE-----\nRDS\n-----END CERTIFICATE-----\n',
    });
  });

  it('throws a clear error when CA path cannot be read', () => {
    expect(() =>
      buildPostgresConnectionOptions({
        POSTGRES_SSL: 'true',
        POSTGRES_SSL_CA_PATH: '/no/such/rds-ca.pem',
      } as NodeJS.ProcessEnv),
    ).toThrow(/POSTGRES_SSL_CA_PATH could not be read/);
  });

  it('parses custom pool limits', () => {
    const options = buildPostgresConnectionOptions({
      POSTGRES_POOL_MAX: '20',
      POSTGRES_POOL_IDLE_TIMEOUT_MS: '60000',
      POSTGRES_POOL_CONNECTION_TIMEOUT_MS: '10000',
    } as NodeJS.ProcessEnv);

    expect(options.extra).toEqual({
      max: 20,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 10_000,
    });
  });

  it('rejects invalid pool values', () => {
    expect(() =>
      buildPostgresConnectionOptions({
        POSTGRES_POOL_MAX: '0',
      } as NodeJS.ProcessEnv),
    ).toThrow(/POSTGRES_POOL_MAX/);
  });
});
