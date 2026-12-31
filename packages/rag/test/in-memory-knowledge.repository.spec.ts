import { InMemoryKnowledgeRepository } from '../src/infrastructure/memory/in-memory-knowledge.repository.js';
import {
  hashContent,
  type DocumentWithChunks,
  type KnowledgeChunk,
} from '../src/domain/knowledge-chunk.js';
import { assertIndexModelMatches, type EmbeddingModelSpec } from '../src/domain/model-governance.js';
import type { SyncPlan } from '../src/application/ports/knowledge-repository.js';

const spec: EmbeddingModelSpec = {
  provider: 'deterministic',
  model: 'deterministic-hash-v1',
  dimensions: 3,
  queryPrefix: '',
  passagePrefix: '',
};

function document(
  chunks: readonly KnowledgeChunk[],
  content: string,
  overrides: Partial<DocumentWithChunks> = {},
): DocumentWithChunks {
  return {
    documentPath: '.opencode/docs/sample.md',
    documentTitle: 'Sample',
    contentHash: hashContent(content),
    category: 'documentation',
    sourceType: 'documentation',
    lastModified: '2026-12-30T00:00:00.000Z',
    chunks,
    ...overrides,
  };
}

function chunk(
  id: string,
  content: string,
  embedding: readonly number[],
  overrides: Partial<KnowledgeChunk> = {},
): KnowledgeChunk {
  return {
    id,
    content,
    documentPath: '.opencode/docs/sample.md',
    documentTitle: 'Sample',
    sectionTitle: null,
    titlePath: ['Sample'],
    chunkIndex: 0,
    contentHash: hashContent(content),
    lastModified: '2026-12-30T00:00:00.000Z',
    category: 'documentation',
    sourceType: 'documentation',
    embeddingModel: spec.model,
    embeddingDimensions: spec.dimensions,
    embedding,
    ...overrides,
  };
}

function plan(upserts: readonly DocumentWithChunks[]): SyncPlan {
  return {
    removedPaths: [],
    upserts,
    ignored: [],
    meta: {
      embeddingProvider: spec.provider,
      embeddingModel: spec.model,
      embeddingDimensions: spec.dimensions,
    },
  };
}

describe('InMemoryKnowledgeRepository', () => {
  it('rejects queries before initialization and on model mismatch', async () => {
    const repository = new InMemoryKnowledgeRepository(spec);
    const initialMeta = await repository.getMeta();
    expect(() => assertIndexModelMatches(spec, initialMeta)).toThrow(/not initialized/);

    await repository.applySync(plan([document([chunk('c1', 'tenant isolation', [1, 0, 0])], 'tenant isolation')]));
    const currentMeta = await repository.getMeta();
    assertIndexModelMatches(spec, currentMeta);

    const wrongSpec: EmbeddingModelSpec = { ...spec, model: 'other', dimensions: 768 };
    expect(() => assertIndexModelMatches(wrongSpec, currentMeta)).toThrow(
      /run "npm run rag:rebuild"/,
    );
  });

  it('applies sync idempotently and removes orphan chunks', async () => {
    const repository = new InMemoryKnowledgeRepository();
    const entry = document([chunk('c1', 'alpha', [1, 0, 0])], 'alpha');
    await repository.applySync(plan([entry]));
    await repository.applySync(plan([entry]));
    expect((await repository.getStatus()).chunkCount).toBe(1);

    await repository.applySync({
      ...plan([]),
      removedPaths: ['.opencode/docs/sample.md'],
    });
    expect((await repository.getStatus()).documentCount).toBe(0);
    expect((await repository.getStatus()).chunkCount).toBe(0);
  });

  it('mirrors PostgreSQL AND lexical semantics and supports metadata filters', async () => {
    const repository = new InMemoryKnowledgeRepository();
    await repository.applySync(
      plan([document([
        chunk('c1', 'tenant isolation is enforced', [1, 0, 0], { chunkIndex: 0 }),
        chunk('c2', 'tenant billing only', [0, 1, 0], {
          chunkIndex: 1,
          category: 'rule',
          sourceType: 'rule',
        }),
      ], 'combined')]),
    );

    const bothTerms = await repository.searchHybrid({
      query: 'tenant isolation',
      queryVector: [1, 0, 0],
      candidateLimit: 10,
    });
    expect(bothTerms.find((row) => row.id === 'c1')?.lexicalRank).toBe(1);
    expect(bothTerms.find((row) => row.id === 'c1')?.vectorRank).toBe(1);
    expect(bothTerms.find((row) => row.id === 'c2')?.lexicalRank).toBeNull();

    const filtered = await repository.searchHybrid({
      query: 'tenant',
      queryVector: [1, 0, 0],
      category: 'rule',
      candidateLimit: 10,
    });
    expect(filtered.map((row) => row.id)).toEqual(['c2']);
  });

  it('refreshes lastModified without re-embedding and tracks controlled rebuilds', async () => {
    const repository = new InMemoryKnowledgeRepository();
    const original = chunk('c1', 'alpha', [1, 0, 0]);
    await repository.applySync(plan([document([original], 'alpha')]));

    await repository.applySync({
      ...plan([]),
      lastModifiedUpdates: [{
        documentPath: original.documentPath,
        lastModified: '2026-12-31T00:00:00.000Z',
      }],
    });
    expect((await repository.getDocumentStates())[0]?.lastModified).toBe(
      '2026-12-31T00:00:00.000Z',
    );

    await repository.resetIndex(768);
    expect(repository.resetDimensions).toEqual([768]);
    expect((await repository.getStatus()).chunkCount).toBe(0);
    expect(await repository.getMeta()).toBeNull();
  });
});
