import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ConfigService } from '@nestjs/config';
import {
  createElasticsearchClient,
  resolveElasticsearchConfig,
} from './elasticsearch-config';
import { SEARCH_INDEX } from './elasticsearch.constants';

describe('elasticsearch config', () => {
  it('applies defaults when no environment variable is set', () => {
    const config = new ConfigService({});

    const resolved = resolveElasticsearchConfig(config);

    expect(resolved.url).toBe('http://localhost:9200');
    expect(resolved.username).toBeUndefined();
    expect(resolved.index).toBe(SEARCH_INDEX);
    expect(resolved.requestTimeoutMs).toBe(30_000);
    expect(resolved.tlsCa).toBeUndefined();
    expect(resolved.tlsRejectUnauthorized).toBe(true);
  });

  it('reads the elasticsearch environment variables', () => {
    const config = new ConfigService({
      ELASTICSEARCH_URL: 'https://es.internal:9200',
      ELASTICSEARCH_USER: 'search-worker',
      ELASTICSEARCH_PASS: 'secret',
      ELASTICSEARCH_INDEX: 'prod_documents',
      ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED: false,
    });

    const resolved = resolveElasticsearchConfig(config);

    expect(resolved.url).toBe('https://es.internal:9200');
    expect(resolved.username).toBe('search-worker');
    expect(resolved.password).toBe('secret');
    expect(resolved.index).toBe('prod_documents');
    expect(resolved.tlsRejectUnauthorized).toBe(false);
  });

  it('creates a lazy client with basic auth when credentials are provided', () => {
    const client = createElasticsearchClient({
      url: 'https://es.internal:9200',
      username: 'search-worker',
      password: 'secret',
      index: SEARCH_INDEX,
      requestTimeoutMs: 1000,
    });

    expect(client).toBeDefined();
  });

  it('prefers ELASTICSEARCH_TLS_CA_PATH over the inline CA', () => {
    const dir = mkdtempSync(join(tmpdir(), 'search-es-ca-'));
    const caPath = join(dir, 'ca.pem');
    writeFileSync(caPath, 'FILE_CA_PEM\n');
    try {
      const config = new ConfigService({
        ELASTICSEARCH_TLS_CA_PATH: caPath,
        ELASTICSEARCH_TLS_CA: 'INLINE_CA_PEM',
      });

      expect(resolveElasticsearchConfig(config).tlsCa).toBe('FILE_CA_PEM\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to the inline CA when no CA path is set', () => {
    const config = new ConfigService({ ELASTICSEARCH_TLS_CA: 'INLINE_CA_PEM' });

    expect(resolveElasticsearchConfig(config).tlsCa).toBe('INLINE_CA_PEM');
  });

  it('throws a contextualized error when the CA file cannot be read', () => {
    const dir = mkdtempSync(join(tmpdir(), 'search-es-ca-'));
    const missingPath = join(dir, 'missing-ca.pem');
    try {
      const config = new ConfigService({
        ELASTICSEARCH_TLS_CA_PATH: missingPath,
      });

      expect(() => resolveElasticsearchConfig(config)).toThrow(
        new RegExp(`ELASTICSEARCH_TLS_CA_PATH could not be read.*${missingPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
