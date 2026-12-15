import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildSearchMongoConnectionOptions } from './mongo-options';

describe('buildSearchMongoConnectionOptions', () => {
  it('defaults to local dev (TLS off, retryWrites false) preserving current behavior', () => {
    const config = buildSearchMongoConnectionOptions({} as NodeJS.ProcessEnv);

    expect(config.uri).toBe('mongodb://localhost:27017/search');
    expect(config.options).toEqual({ retryWrites: false });
  });

  it('enables TLS with rejectUnauthorized true by default and reads CA from path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongo-ca-'));
    const caPath = path.join(dir, 'rds-combined-ca-bundle.pem');
    fs.writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nDOCDB\n-----END CERTIFICATE-----\n');

    const config = buildSearchMongoConnectionOptions({
      MONGO_URI: 'mongodb://user:pass@docdb.cluster:27017/search?replicaSet=rs0',
      MONGO_TLS: 'true',
      MONGO_TLS_CA_PATH: caPath,
      MONGO_RETRY_WRITES: 'false',
      MONGO_REPLICA_SET: 'rs0',
      MONGO_READ_PREFERENCE: 'secondaryPreferred',
    } as NodeJS.ProcessEnv);

    expect(config.uri).toBe('mongodb://user:pass@docdb.cluster:27017/search?replicaSet=rs0');
    expect(config.options).toEqual({
      retryWrites: false,
      tls: true,
      tlsAllowInvalidCertificates: false,
      ca: '-----BEGIN CERTIFICATE-----\nDOCDB\n-----END CERTIFICATE-----\n',
      replicaSet: 'rs0',
      readPreference: 'secondaryPreferred',
    });
  });

  it('passes directConnection when set', () => {
    const config = buildSearchMongoConnectionOptions({
      MONGO_DIRECT_CONNECTION: 'false',
    } as NodeJS.ProcessEnv);

    expect(config.options).toMatchObject({ directConnection: false, retryWrites: false });
  });

  it('throws a clear error when CA path cannot be read', () => {
    expect(() =>
      buildSearchMongoConnectionOptions({
        MONGO_TLS: 'true',
        MONGO_TLS_CA_PATH: '/no/such/docdb-ca.pem',
      } as NodeJS.ProcessEnv),
    ).toThrow(/MONGO_TLS_CA_PATH could not be read/);
  });

  it('builds a DocumentDB-typical config (tls + ca + retryWrites=false + replicaSet=rs0)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongo-docdb-'));
    const caPath = path.join(dir, 'global-bundle.pem');
    fs.writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nAWS\n-----END CERTIFICATE-----\n');

    const config = buildSearchMongoConnectionOptions({
      MONGO_URI: 'mongodb://saas:secret@docdb.cluster-xxx.eu-west-1.docdb.amazonaws.com:27017/search',
      MONGO_TLS: 'true',
      MONGO_TLS_CA_PATH: caPath,
      MONGO_RETRY_WRITES: 'false',
      MONGO_REPLICA_SET: 'rs0',
      MONGO_READ_PREFERENCE: 'secondaryPreferred',
    } as NodeJS.ProcessEnv);

    expect(config.options).toEqual({
      retryWrites: false,
      tls: true,
      tlsAllowInvalidCertificates: false,
      ca: '-----BEGIN CERTIFICATE-----\nAWS\n-----END CERTIFICATE-----\n',
      replicaSet: 'rs0',
      readPreference: 'secondaryPreferred',
    });
  });
});
