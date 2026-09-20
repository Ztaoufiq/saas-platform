import { Client } from '@elastic/elasticsearch';
import type { ConfigService } from '@nestjs/config';
import { SEARCH_INDEX } from './elasticsearch.constants';

export interface ElasticsearchConfig {
  url: string;
  username?: string;
  password?: string;
  index: string;
  requestTimeoutMs: number;
}

export function resolveElasticsearchConfig(
  config: ConfigService,
): ElasticsearchConfig {
  return {
    url: config.get<string>('ELASTICSEARCH_URL', 'http://localhost:9200'),
    username: config.get<string>('ELASTICSEARCH_USER'),
    password: config.get<string>('ELASTICSEARCH_PASS'),
    index: config.get<string>('ELASTICSEARCH_INDEX', SEARCH_INDEX),
    requestTimeoutMs: config.get<number>(
      'ELASTICSEARCH_REQUEST_TIMEOUT_MS',
      30_000,
    ),
  };
}

export function createElasticsearchClient(
  cfg: ElasticsearchConfig,
): Client {
  return new Client({
    node: cfg.url,
    auth: cfg.username
      ? { username: cfg.username, password: cfg.password ?? '' }
      : undefined,
    requestTimeout: cfg.requestTimeoutMs,
  });
}