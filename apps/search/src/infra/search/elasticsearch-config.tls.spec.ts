jest.mock('@elastic/elasticsearch', () => ({ Client: jest.fn() }));

import { Client } from '@elastic/elasticsearch';
import {
  createElasticsearchClient,
  type ElasticsearchConfig,
} from './elasticsearch-config';

const clientMock = Client as unknown as jest.Mock;

const baseConfig: ElasticsearchConfig = {
  url: 'http://localhost:9200',
  index: 'search_documents',
  requestTimeoutMs: 30_000,
};

describe('createElasticsearchClient TLS options', () => {
  beforeEach(() => {
    clientMock.mockClear();
  });

  it('keeps the local http default without any TLS option', () => {
    createElasticsearchClient(baseConfig);

    expect(clientMock).toHaveBeenCalledWith({
      node: 'http://localhost:9200',
      auth: undefined,
      requestTimeout: 30_000,
    });
  });

  it('passes the resolved CA bundle and enforces certificate verification', () => {
    createElasticsearchClient({ ...baseConfig, url: 'https://es.internal:9200', tlsCa: 'CA_PEM' });

    expect(clientMock).toHaveBeenCalledWith({
      node: 'https://es.internal:9200',
      auth: undefined,
      requestTimeout: 30_000,
      tls: { ca: 'CA_PEM', rejectUnauthorized: true },
    });
  });

  it('honors an explicit opt-out of certificate verification', () => {
    createElasticsearchClient({
      ...baseConfig,
      url: 'https://es.internal:9200',
      tlsRejectUnauthorized: false,
    });

    expect(clientMock).toHaveBeenCalledWith({
      node: 'https://es.internal:9200',
      auth: undefined,
      requestTimeout: 30_000,
      tls: { ca: undefined, rejectUnauthorized: false },
    });
  });
});
