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
  });

  it('reads the elasticsearch environment variables', () => {
    const config = new ConfigService({
      ELASTICSEARCH_URL: 'https://es.internal:9200',
      ELASTICSEARCH_USER: 'search-worker',
      ELASTICSEARCH_PASS: 'secret',
      ELASTICSEARCH_INDEX: 'prod_documents',
    });

    const resolved = resolveElasticsearchConfig(config);

    expect(resolved.url).toBe('https://es.internal:9200');
    expect(resolved.username).toBe('search-worker');
    expect(resolved.password).toBe('secret');
    expect(resolved.index).toBe('prod_documents');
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
});