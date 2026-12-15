import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildSearchPostgresConnectionOptions } from './postgres-options';

describe('buildSearchPostgresConnectionOptions', () => {
  it('defaults to SSL disabled and conservative pool limits (local dev)', () => {
    const options = buildSearchPostgresConnectionOptions({} as NodeJS.ProcessEnv);

    expect(options.ssl).toBe(false);
    expect(options.extra).toEqual({
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  });

  it('enables SSL with rejectUnauthorized true by default', () => {
    const options = buildSearchPostgresConnectionOptions({
      POSTGRES_RO_SSL: 'true',
    } as NodeJS.ProcessEnv);

    expect(options.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('reads CA from POSTGRES_RO_SSL_CA_PATH', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-ro-ca-'));
    const caPath = path.join(dir, 'rds-ca.pem');
    fs.writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nRDSRO\n-----END CERTIFICATE-----\n');

    const options = buildSearchPostgresConnectionOptions({
      POSTGRES_RO_SSL: 'true',
      POSTGRES_RO_SSL_CA_PATH: caPath,
    } as NodeJS.ProcessEnv);

    expect(options.ssl).toEqual({
      rejectUnauthorized: true,
      ca: '-----BEGIN CERTIFICATE-----\nRDSRO\n-----END CERTIFICATE-----\n',
    });
  });

  it('parses custom pool limits', () => {
    const options = buildSearchPostgresConnectionOptions({
      POSTGRES_RO_POOL_MAX: '5',
      POSTGRES_RO_POOL_IDLE_TIMEOUT_MS: '15000',
      POSTGRES_RO_POOL_CONNECTION_TIMEOUT_MS: '3000',
    } as NodeJS.ProcessEnv);

    expect(options.extra).toEqual({
      max: 5,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 3_000,
    });
  });
});
