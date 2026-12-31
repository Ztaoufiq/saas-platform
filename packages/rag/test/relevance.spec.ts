import {
  computeLexicalCoverage,
  cosineSimilarityFromDistance,
  fuseAndFilter,
  rrfScore,
  type HybridSearchRow,
  type RelevanceThresholds,
} from '../src/domain/relevance.js';
import {
  assertIndexModelMatches,
  assertEmbeddingDimensions,
} from '../src/domain/model-governance.js';
import {
  EmbeddingModelMismatchError,
  IndexNotInitializedError,
  RagConfigurationError,
} from '../src/domain/errors.js';
import type { IndexMeta } from '../src/domain/knowledge-chunk.js';
import type { EmbeddingModelSpec } from '../src/domain/model-governance.js';

const thresholds: RelevanceThresholds = {
  topK: 5,
  rrfK: 60,
  minRrfScore: 0.01,
  minCosineSimilarity: 0.2,
  minLexicalCoverage: 0.2,
  minMargin: 0.002,
};

const spec: EmbeddingModelSpec = {
  provider: 'bge-m3',
  model: 'BAAI/bge-m3',
  dimensions: 1024,
  queryPrefix: '',
  passagePrefix: '',
};

const meta: IndexMeta = {
  id: 1,
  embeddingProvider: 'bge-m3',
  embeddingModel: 'BAAI/bge-m3',
  embeddingDimensions: 1024,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-30T00:00:00.000Z',
};

function row(overrides: Partial<HybridSearchRow> & { id: string }): HybridSearchRow {
  return {
    content: 'tenant isolation with tenantId filtering in repositories',
    documentPath: '.opencode/docs/architecture.md',
    documentTitle: 'Architecture',
    sectionTitle: 'Multi-tenant',
    titlePath: ['Architecture', 'Multi-tenant'],
    chunkIndex: 0,
    contentHash: 'a'.repeat(64),
    lastModified: '2026-12-30T00:00:00.000Z',
    category: 'documentation',
    sourceType: 'documentation',
    embeddingModel: 'BAAI/bge-m3',
    lexicalRank: 1,
    lexicalScore: 0.8,
    vectorRank: 1,
    cosineDistance: 0.15,
    ...overrides,
  };
}

describe('relevance and model governance', () => {
  it('computes RRF, cosine similarity and lexical coverage', () => {
    expect(rrfScore(1, 60)).toBeCloseTo(1 / 61);
    expect(rrfScore(null, 60)).toBe(0);
    expect(cosineSimilarityFromDistance(0.2)).toBeCloseTo(0.8);
    expect(computeLexicalCoverage('TenantGuard isolation', 'tenantguard enforces isolation')).toBe(1);
    expect(computeLexicalCoverage('risotto safran', 'tenant isolation')).toBe(0);
  });

  it('fuses lexical and vector ranks with provenance and matchedMode', () => {
    const hits = fuseAndFilter(
      [
        row({ id: 'a', lexicalRank: 1, vectorRank: 2, cosineDistance: 0.1 }),
        row({ id: 'b', lexicalRank: null, vectorRank: 1, cosineDistance: 0.05 }),
      ],
      'tenant isolation tenantId',
      thresholds,
    );
    expect(hits).toHaveLength(2);
    expect(hits[0]?.matchedMode).toBe('hybrid');
    expect(hits[0]?.score).toBeCloseTo(1 / 61 + 1 / 62);
    expect(hits[1]?.matchedMode).toBe('semantic');
    expect(hits[0]?.contentHash).toHaveLength(64);
  });

  it('returns [] when no candidate passes the relevance gates', () => {
    expect(
      fuseAndFilter(
        [row({ id: 'offtopic', content: 'cooking recipe with saffron', lexicalRank: 1, vectorRank: 1 })],
        'TenantGuard isolation',
        thresholds,
      ),
    ).toEqual([]);

    expect(
      fuseAndFilter(
        [row({ id: 'weak', lexicalRank: 50, vectorRank: 50, cosineDistance: 0.9 })],
        'tenant isolation tenantId',
        thresholds,
      ),
    ).toEqual([]);

    expect(
      fuseAndFilter(
        [row({ id: 'no-margin', lexicalRank: 120, vectorRank: 120, cosineDistance: 0.2 })],
        'tenant isolation tenantId',
        thresholds,
      ),
    ).toEqual([]);
  });

  it('accepts matching model and rejects mismatches or uninitialized index', () => {
    expect(() => assertIndexModelMatches(spec, meta)).not.toThrow();
    expect(() => assertIndexModelMatches(spec, null, { allowUninitialized: true })).not.toThrow();
    expect(() => assertIndexModelMatches(spec, null)).toThrow(IndexNotInitializedError);
    expect(() =>
      assertIndexModelMatches(
        { ...spec, dimensions: 768 },
        meta,
      ),
    ).toThrow(EmbeddingModelMismatchError);
    expect(() =>
      assertIndexModelMatches(
        { ...spec, model: 'intfloat/multilingual-e5-base' },
        meta,
      ),
    ).toThrow(/rag:rebuild/);
    expect(() => assertEmbeddingDimensions(0)).toThrow(RagConfigurationError);
    expect(() => assertEmbeddingDimensions(1024)).not.toThrow();
  });
});
