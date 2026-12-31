import { RetrieveKnowledgeUseCase } from '../src/application/retrieval/retrieve-knowledge.use-case.js';
import {
  EmbeddingModelMismatchError,
  IndexNotInitializedError,
  InvalidQueryError,
} from '../src/domain/errors.js';
import type { RelevanceThresholds } from '../src/domain/relevance.js';
import {
  InMemoryKnowledgeRepository,
  StubEmbeddingProvider,
} from './fakes.js';

const thresholds: RelevanceThresholds = {
  topK: 4,
  rrfK: 60,
  minRrfScore: 0.008,
  minCosineSimilarity: 0.05,
  minLexicalCoverage: 0.2,
  minMargin: 0.001,
};

describe('RetrieveKnowledgeUseCase', () => {
  const provider = new StubEmbeddingProvider();
  const meta = {
    id: 1 as const,
    embeddingProvider: 'deterministic',
    embeddingModel: 'deterministic-hash-v1',
    embeddingDimensions: 768,
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
  };

  it('fuses hybrid results and preserves full provenance', async () => {
    const repository = new InMemoryKnowledgeRepository();
    repository.meta = meta;
    repository.chunks.set('chunk-1', {
      id: 'chunk-1',
      content: 'Tenant isolation relies on tenantId in every repository query.',
      documentPath: '.opencode/rules/security.md',
      documentTitle: 'Security',
      sectionTitle: 'Multi-tenant',
      titlePath: ['Security', 'Multi-tenant'],
      chunkIndex: 0,
      contentHash: 'a'.repeat(64),
      sourceType: 'rule',
      lastModified: '2026-12-30T00:00:00.000Z',
      category: 'rule',
      embeddingModel: 'deterministic-hash-v1',
      embeddingDimensions: 768,
      embedding: await provider.embedQuery('tenant isolation tenantId'),
    });

    const useCase = new RetrieveKnowledgeUseCase({
      embeddingProvider: provider,
      repository,
      thresholds,
    });
    const hits = await useCase.execute('tenant isolation tenantId');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.documentPath).toBe('.opencode/rules/security.md');
    expect(hits[0]?.matchedMode).toBe('hybrid');
    expect(hits[0]?.score).toBeGreaterThan(0);
    expect(hits[0]?.contentHash).toHaveLength(64);
  });

  it('returns [] for off-topic queries that fail relevance gates', async () => {
    const repository = new InMemoryKnowledgeRepository();
    repository.meta = meta;
    const useCase = new RetrieveKnowledgeUseCase({
      embeddingProvider: provider,
      repository,
      thresholds,
    });
    expect(await useCase.execute('risotto safran cuisine')).toEqual([]);
  });

  it('rejects empty queries and model mismatches', async () => {
    const repository = new InMemoryKnowledgeRepository();
    const useCase = new RetrieveKnowledgeUseCase({
      embeddingProvider: provider,
      repository,
      thresholds,
    });
    await expect(useCase.execute('   ')).rejects.toThrow(InvalidQueryError);
    await expect(useCase.execute('tenant isolation')).rejects.toThrow(
      IndexNotInitializedError,
    );
    repository.meta = { ...meta, embeddingDimensions: 1024 };
    await expect(useCase.execute('tenant isolation')).rejects.toThrow(
      EmbeddingModelMismatchError,
    );
  });
});
