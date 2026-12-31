import { loadRagConfig } from '../src/infrastructure/config/rag-config.js';
import { RagConfigurationError } from '../src/domain/errors.js';

describe('loadRagConfig', () => {
  it('uses validated defaults for bge-m3', () => {
    const config = loadRagConfig({ env: {}, repoRoot: '/workspace' });
    expect(config.embeddingSpec).toEqual({
      provider: 'bge-m3',
      model: 'BAAI/bge-m3',
      dimensions: 1024,
      queryPrefix: '',
      passagePrefix: '',
    });
    expect(config.chunkTokens).toBe(600);
    expect(config.chunkOverlap).toBe(80);
    expect(config.thresholds.topK).toBe(8);
    expect(config.databaseUrl).toBe('postgresql://rag:rag_local_dev@127.0.0.1:5433/rag');
  });

  it('documents e5 prefixes and dimensions', () => {
    const config = loadRagConfig({
      env: { RAG_EMBEDDING_PROVIDER: 'multilingual-e5-base' },
      repoRoot: '/workspace',
    });
    expect(config.embeddingSpec.dimensions).toBe(768);
    expect(config.embeddingSpec.queryPrefix).toBe('query: ');
    expect(config.embeddingSpec.passagePrefix).toBe('passage: ');
  });

  it('fails closed on unknown providers and out-of-range values', () => {
    expect(() =>
      loadRagConfig({ env: { RAG_EMBEDDING_PROVIDER: 'openai' }, repoRoot: '/workspace' }),
    ).toThrow(RagConfigurationError);
    expect(() =>
      loadRagConfig({ env: { RAG_TOP_K: '999' }, repoRoot: '/workspace' }),
    ).toThrow(RagConfigurationError);
    expect(() =>
      loadRagConfig({
        env: { RAG_EMBEDDING_DIMENSIONS: '768' },
        repoRoot: '/workspace',
      }),
    ).toThrow(/conflicts with known model/);
  });

  it('requires explicit dimensions for unknown models', () => {
    expect(() =>
      loadRagConfig({
        env: { RAG_EMBEDDING_MODEL: 'custom/model-v1' },
        repoRoot: '/workspace',
      }),
    ).toThrow(/requires explicit RAG_EMBEDDING_DIMENSIONS/);
    const config = loadRagConfig({
      env: { RAG_EMBEDDING_MODEL: 'custom/model-v1', RAG_EMBEDDING_DIMENSIONS: '512' },
      repoRoot: '/workspace',
    });
    expect(config.embeddingSpec.dimensions).toBe(512);
  });

  it('gates deterministic provider to tests and eval', () => {
    expect(() =>
      loadRagConfig({ env: { RAG_EMBEDDING_PROVIDER: 'deterministic' }, repoRoot: '/workspace' }),
    ).toThrow(/restricted to tests/);
    const config = loadRagConfig({
      env: { RAG_EMBEDDING_PROVIDER: 'deterministic' },
      allowDeterministic: true,
      repoRoot: '/workspace',
    });
    expect(config.embeddingSpec.model).toBe('deterministic-hash-v1');
    expect(config.embeddingSpec.dimensions).toBe(768);
  });
});
