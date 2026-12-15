import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildMongoConnectionOptions } from './mongo-options';

describe('buildMongoConnectionOptions', () => {
  it('defaults to local dev (TLS off, retryWrites false) preserving current behavior', () => {
    const config = buildMongoConnectionOptions({} as NodeJS.ProcessEnv);

    expect(config.uri).toBe('mongodb://localhost:27017/saas');
    expect(config.options).toEqual({ retryWrites: false });
  });

  it('enables TLS with rejectUnauthorized true by default and reads CA from path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongo-ca-'));
    const caPath = path.join(dir, 'rds-combined-ca-bundle.pem');
    fs.writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nDOCDB\n-----END CERTIFICATE-----\n');

    const config = buildMongoConnectionOptions({
      MONGO_URI: 'mongodb://user:pass@docdb.cluster:27017/saas?replicaSet=rs0',
      MONGO_TLS: 'true',
      MONGO_TLS_CA_PATH: caPath,
      MONGO_RETRY_WRITES: 'false',
      MONGO_REPLICA_SET: 'rs0',
      MONGO_READ_PREFERENCE: 'secondaryPreferred',
    } as NodeJS.ProcessEnv);

    expect(config.uri).toBe('mongodb://user:pass@docdb.cluster:27017/saas?replicaSet=rs0');
    expect(config.options).toEqual({
      retryWrites: false,
      tls: true,
      tlsAllowInvalidCertificates: false,
      ca: '-----BEGIN CERTIFICATE-----\nDOCDB\n-----END CERTIFICATE-----\n',
      replicaSet: 'rs0',
      readPreference: 'secondaryPreferred',
    });
  });

  it('supports inline CA and rejectUnauthorized override', () => {
    const config = buildMongoConnectionOptions({
      MONGO_TLS: 'true',
      MONGO_TLS_REJECT_UNAUTHORIZED: 'false',
      MONGO_TLS_CA: '-----BEGIN CERTIFICATE-----\nINLINE\n-----END CERTIFICATE-----',
    } as NodeJS.ProcessEnv);

    expect(config.options).toMatchObject({
      tls: true,
      tlsAllowInvalidCertificates: true,
      ca: '-----BEGIN CERTIFICATE-----\nINLINE\n-----END CERTIFICATE-----',
      retryWrites: false,
    });
  });

  it('passes directConnection when set', () => {
    const config = buildMongoConnectionOptions({
      MONGO_DIRECT_CONNECTION: 'true',
    } as NodeJS.ProcessEnv);

    expect(config.options).toMatchObject({ directConnection: true, retryWrites: false });
  });

  it('keeps retryWrites false by default even without TLS (DocumentDB-safe default)', () => {
    const config = buildMongoConnectionOptions({ MONGO_RETRY_WRITES: 'false' } as NodeJS.ProcessEnv);
    expect(config.options.retryWrites).toBe(false);
  });

  it('allows opting into retryWrites explicitly (non-DocumentDB Mongo)', () => {
    const config = buildMongoConnectionOptions({ MONGO_RETRY_WRITES: 'true' } as NodeJS.ProcessEnv);
    expect(config.options.retryWrites).toBe(true);
  });

  it('throws a clear error when CA path cannot be read', () => {
    expect(() =>
      buildMongoConnectionOptions({
        MONGO_TLS: 'true',
        MONGO_TLS_CA_PATH: '/no/such/docdb-ca.pem',
      } as NodeJS.ProcessEnv),
    ).toThrow(/MONGO_TLS_CA_PATH could not be read/);
  });

  it('throws a clear error when CA path points to an empty file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongo-ca-empty-'));
    const caPath = path.join(dir, 'empty.pem');
    fs.writeFileSync(caPath, '   \n');

    expect(() =>
      buildMongoConnectionOptions({
        MONGO_TLS: 'true',
        MONGO_TLS_CA_PATH: caPath,
      } as NodeJS.ProcessEnv),
    ).toThrow(/points to an empty file/);
  });

  it('builds a DocumentDB-typical config (tls + ca + retryWrites=false + replicaSet=rs0)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongo-docdb-'));
    const caPath = path.join(dir, 'global-bundle.pem');
    fs.writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nAWS\n-----END CERTIFICATE-----\n');

    const config = buildMongoConnectionOptions({
      MONGO_URI: 'mongodb://saas:secret@docdb.cluster-xxx.eu-west-1.docdb.amazonaws.com:27017/saas?replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false',
      MONGO_TLS: 'true',
      MONGO_TLS_CA_PATH: caPath,
      MONGO_TLS_REJECT_UNAUTHORIZED: 'true',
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
