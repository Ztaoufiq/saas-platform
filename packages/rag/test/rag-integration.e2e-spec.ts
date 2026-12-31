import { PgKnowledgeRepository } from '../src/infrastructure/postgres/pg-knowledge.repository.js';
import { DeterministicEmbeddingProvider } from '../src/infrastructure/embeddings/deterministic-embedding.provider.js';
import { MarkdownParser } from '../src/infrastructure/parsing/markdown-parser.js';
import { SemanticChunker } from '../src/infrastructure/chunking/semantic-chunker.js';
import { SecretScanner } from '../src/infrastructure/security/secret-scanner.js';
import { SyncKnowledgeUseCase } from '../src/application/ingestion/sync-knowledge.use-case.js';
import { RebuildIndexUseCase } from '../src/application/ingestion/rebuild-index.use-case.js';
import { RetrieveKnowledgeUseCase } from '../src/application/retrieval/retrieve-knowledge.use-case.js';
import { EvaluateRetrievalUseCase } from '../src/application/evaluation/evaluate-retrieval.use-case.js';
import type { RelevanceThresholds } from '../src/domain/relevance.js';
import { InMemoryDocumentSource } from './fakes.js';

const databaseUrl = process.env.RAG_DATABASE_URL;
const describeIf = databaseUrl === undefined ? describe.skip : describe;

const thresholds: RelevanceThresholds = {
  topK: 5,
  rrfK: 60,
  minRrfScore: 0.008,
  minCosineSimilarity: 0.05,
  minLexicalCoverage: 0.2,
  minMargin: 0.001,
};

describeIf('RAG PostgreSQL integration (deterministic embeddings)', () => {
  let repository: PgKnowledgeRepository;
  let source: InMemoryDocumentSource;
  let sync: SyncKnowledgeUseCase;
  let retrieve: RetrieveKnowledgeUseCase;
  let evaluate: EvaluateRetrievalUseCase;

  beforeAll(async () => {
    repository = PgKnowledgeRepository.fromDatabaseUrl(databaseUrl as string);
    await repository.initialize();
    await repository.resetIndex(768);
    const provider = new DeterministicEmbeddingProvider();
    source = new InMemoryDocumentSource();
    sync = new SyncKnowledgeUseCase({
      discovery: source,
      reader: source,
      parser: new MarkdownParser(),
      chunker: new SemanticChunker({ maxTokens: 200, overlapTokens: 40 }),
      secretScanner: new SecretScanner(),
      embeddingProvider: provider,
      repository,
    });
    retrieve = new RetrieveKnowledgeUseCase({
      embeddingProvider: provider,
      repository,
      thresholds,
    });
    evaluate = new EvaluateRetrievalUseCase({
      retrieve,
      repository,
      discovery: source,
      reader: source,
      embeddingProvider: provider,
      questions: [
        {
          id: 'tenant-isolation',
          query: 'tenant isolation tenantId',
          expectedDocumentPaths: ['.opencode/rules/security.md'],
        },
        {
          id: 'no-answer',
          query: 'saffron risotto recipe',
          expectedDocumentPaths: [],
          mustReturnEmpty: true,
        },
      ],
    });
  });

  afterAll(async () => {
    await repository?.close();
  });

  it('syncs incrementally, excludes secrets and retrieves with provenance', async () => {
    const securityPath = '.opencode/rules/security.md';
    source.set(
      securityPath,
      '# Security\n\n## Multi-tenant\n\nTenant isolation relies on tenantId filtering in every repository.\n',
    );
    source.set(
      '.opencode/docs/leak.md',
      '# Leak\n\nJWT_SECRET=9f8c7d6e5b4a3210fedcba9876543210aaBBccDD\n',
    );

    const first = await sync.execute();
    expect(first.secretDocuments).toEqual(['.opencode/docs/leak.md']);
    expect(first.indexedChunks).toBeGreaterThan(0);

    const hits = await retrieve.execute('tenant isolation tenantId');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.documentPath).toBe(securityPath);
    expect(hits[0]?.contentHash).toHaveLength(64);
    expect(['hybrid', 'lexical', 'semantic']).toContain(hits[0]?.matchedMode);

    const second = await sync.execute();
    expect(second.indexedDocuments).toBe(0);
    expect(second.unchangedDocuments).toBe(1);

    const report = await evaluate.execute();
    expect(report.integrity.staleDocuments).toEqual([]);
    expect(report.integrity.indexedDeletedPaths).toEqual([]);
    expect(report.questions.every((question) => question.passed)).toBe(true);
  });

  it('replaces chunks on document modification and removes them on deletion', async () => {
    const path = '.opencode/rules/security.md';
    source.set(path, '# Security\n\n## Outbox\n\nTransactional outbox guarantees atomicity.\n');
    const updated = await sync.execute();
    expect(updated.indexedDocuments).toBe(1);
    expect(await retrieve.execute('tenant isolation tenantId')).toEqual([]);
    expect((await retrieve.execute('transactional outbox atomicity')).length).toBeGreaterThan(0);

    source.remove(path);
    const removed = await sync.execute();
    expect(removed.removedDocuments).toBe(1);
    expect(await retrieve.execute('transactional outbox atomicity')).toEqual([]);
  });

  it('rebuilds the index with the current embedding dimensions', async () => {
    const provider = new DeterministicEmbeddingProvider();
    const rebuilt = await new RebuildIndexUseCase({
      repository,
      embeddingProvider: provider,
      sync,
    }).execute();
    expect(rebuilt.embeddingModel).toBe('deterministic-hash-v1');
    expect((await repository.getMeta())?.embeddingDimensions).toBe(768);
  });
});
