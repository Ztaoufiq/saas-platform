import { OllamaEmbeddingProvider } from '../src/infrastructure/embeddings/ollama-embedding.provider.js';
import {
  EmbeddingProviderError,
  EmbeddingVectorError,
} from '../src/domain/errors.js';
import type { EmbeddingModelSpec } from '../src/domain/model-governance.js';

const bgeSpec: EmbeddingModelSpec = {
  provider: 'bge-m3',
  model: 'BAAI/bge-m3',
  dimensions: 3,
  queryPrefix: '',
  passagePrefix: '',
};

const e5Spec: EmbeddingModelSpec = {
  provider: 'multilingual-e5-base',
  model: 'intfloat/multilingual-e5-base',
  dimensions: 3,
  queryPrefix: 'query: ',
  passagePrefix: 'passage: ',
};

type FetchInput = Parameters<typeof fetch>[0];

function mockFetch(payload: unknown, status = 200) {
  return jest.fn(async (_input: FetchInput, _init?: RequestInit) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => payload,
    }) as Response,
  );
}

describe('OllamaEmbeddingProvider', () => {
  it('posts model and input to /api/embed with exact dimensions', async () => {
    const fetchImpl = mockFetch({ embeddings: [[0.1, 0.2, 0.3]] });
    const provider = new OllamaEmbeddingProvider(bgeSpec, {
      ollamaUrl: 'http://127.0.0.1:11434/',
      timeoutMs: 1000,
      fetchImpl,
    });
    await expect(provider.embedQuery('tenant isolation')).resolves.toEqual([0.1, 0.2, 0.3]);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/api/embed',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'BAAI/bge-m3', input: ['tenant isolation'] }),
      }),
    );
  });

  it('applies query:/passage: prefixes for e5', async () => {
    const fetchImpl = mockFetch({ embeddings: [[1, 0, 0], [0, 1, 0]] });
    const provider = new OllamaEmbeddingProvider(e5Spec, {
      ollamaUrl: 'http://127.0.0.1:11434',
      timeoutMs: 1000,
      fetchImpl,
    });
    await provider.embedPassages(['passage one', 'passage two']);
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual({
      model: 'intfloat/multilingual-e5-base',
      input: ['passage: passage one', 'passage: passage two'],
    });
    const queryFetch = mockFetch({ embeddings: [[0, 0, 1]] });
    const queryProvider = new OllamaEmbeddingProvider(e5Spec, {
      ollamaUrl: 'http://127.0.0.1:11434',
      timeoutMs: 1000,
      fetchImpl: queryFetch,
    });
    await queryProvider.embedQuery('question');
    expect(JSON.parse(String(queryFetch.mock.calls[0]?.[1]?.body))).toEqual({
      model: 'intfloat/multilingual-e5-base',
      input: ['query: question'],
    });
  });

  it.each([
    ['wrong dimensions', { embeddings: [[0.1, 0.2]] }, EmbeddingVectorError],
    ['empty vector', { embeddings: [[]] }, EmbeddingVectorError],
    ['non-finite value', { embeddings: [[0.1, NaN, 0.3]] }, EmbeddingVectorError],
    ['missing embeddings', {}, EmbeddingProviderError],
    ['count mismatch', { embeddings: [] }, EmbeddingProviderError],
  ])('rejects %s', async (_label, payload, ErrorClass) => {
    const fetchImpl = mockFetch(payload);
    const provider = new OllamaEmbeddingProvider(bgeSpec, {
      ollamaUrl: 'http://127.0.0.1:11434',
      timeoutMs: 1000,
      fetchImpl,
    });
    await expect(provider.embedQuery('tenant')).rejects.toThrow(ErrorClass);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries transient HTTP failures once then fails closed', async () => {
    const fetchImpl = jest.fn(async (_input: FetchInput, _init?: RequestInit) =>
      ({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) }) as Response,
    );
    const provider = new OllamaEmbeddingProvider(bgeSpec, {
      ollamaUrl: 'http://127.0.0.1:11434',
      timeoutMs: 1000,
      fetchImpl,
    });
    await expect(provider.embedQuery('tenant')).rejects.toThrow(EmbeddingProviderError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
