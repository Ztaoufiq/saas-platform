import { readFileSync } from 'fs';
import { Client } from '@elastic/elasticsearch';
import type { ConfigService } from '@nestjs/config';
import { SEARCH_INDEX } from './elasticsearch.constants';

export interface ElasticsearchConfig {
  url: string;
  username?: string;
  password?: string;
  index: string;
  requestTimeoutMs: number;
  tlsCa?: string;
  tlsRejectUnauthorized?: boolean;
}

function loadTlsCa(config: ConfigService): string | undefined {
  const caPath = config.get<string>('ELASTICSEARCH_TLS_CA_PATH');
  if (caPath && caPath.trim().length > 0) {
    try {
      return readFileSync(caPath).toString();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `ELASTICSEARCH_TLS_CA_PATH could not be read ("${caPath}"): ${reason}`,
        { cause: error },
      );
    }
  }
  const inline = config.get<string>('ELASTICSEARCH_TLS_CA');
  if (inline && inline.trim().length > 0) {
    return inline;
  }
  return undefined;
}

export function resolveElasticsearchConfig(
  config: ConfigService,
): ElasticsearchConfig {
  const tlsRejectUnauthorized =
    config.get<boolean>('ELASTICSEARCH_TLS_REJECT_UNAUTHORIZED', true) ?? true;
  return {
    url: config.get<string>('ELASTICSEARCH_URL', 'http://localhost:9200'),
    username: config.get<string>('ELASTICSEARCH_USER'),
    password: config.get<string>('ELASTICSEARCH_PASS'),
    index: config.get<string>('ELASTICSEARCH_INDEX', SEARCH_INDEX),
    requestTimeoutMs: config.get<number>(
      'ELASTICSEARCH_REQUEST_TIMEOUT_MS',
      30_000,
    ),
    tlsCa: loadTlsCa(config),
    tlsRejectUnauthorized,
  };
}

export function createElasticsearchClient(
  cfg: ElasticsearchConfig,
): Client {
  const hasTlsCa = typeof cfg.tlsCa === 'string' && cfg.tlsCa.length > 0;
  const tls =
    hasTlsCa || cfg.tlsRejectUnauthorized === false
      ? {
          ca: hasTlsCa ? cfg.tlsCa : undefined,
          rejectUnauthorized: cfg.tlsRejectUnauthorized !== false,
        }
      : undefined;
  return new Client({
    node: cfg.url,
    auth: cfg.username
      ? { username: cfg.username, password: cfg.password ?? '' }
      : undefined,
    requestTimeout: cfg.requestTimeoutMs,
    ...(tls ? { tls } : {}),
  });
}