import { MarkdownParser } from '../src/infrastructure/parsing/markdown-parser.js';
import { SemanticChunker } from '../src/infrastructure/chunking/semantic-chunker.js';
import { SecretScanner } from '../src/infrastructure/security/secret-scanner.js';
import { SyncKnowledgeUseCase } from '../src/application/ingestion/sync-knowledge.use-case.js';
import { hashContent } from '../src/domain/knowledge-chunk.js';
import { EmbeddingModelMismatchError } from '../src/domain/errors.js';
import type { EmbeddingProvider } from '../src/application/ports/embedding-provider.js';
import {
  InMemoryDocumentSource,
  InMemoryKnowledgeRepository,
  StubEmbeddingProvider,
} from './fakes.js';

function makeSync(
  source: InMemoryDocumentSource,
  repository: InMemoryKnowledgeRepository,
  embeddingProvider: EmbeddingProvider = new StubEmbeddingProvider(),
) {
  return new SyncKnowledgeUseCase({
    discovery: source,
    reader: source,
    parser: new MarkdownParser(),
    chunker: new SemanticChunker({ maxTokens: 160, overlapTokens: 30 }),
    secretScanner: new SecretScanner(),
    embeddingProvider,
    repository,
    embeddingBatchSize: 4,
  });
}

describe('SyncKnowledgeUseCase', () => {
  it('indexes chunks with provenance and skips unchanged documents', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    const content = '# Architecture\n\n## Tenants\n\nTenant isolation relies on tenantId filtering.\n';
    source.set('.opencode/docs/architecture.md', content);
    const sync = makeSync(source, repository);

    const first = await sync.execute();
    expect(first.indexedDocuments).toBe(1);
    expect(first.indexedChunks).toBeGreaterThan(0);
    expect(first.unchangedDocuments).toBe(0);
    expect(first.embeddingModel).toBe('deterministic-hash-v1');
    expect(repository.chunks.size).toBe(first.indexedChunks);
    expect([...repository.chunks.values()][0]?.contentHash).toBe(hashContent(content));

    const second = await sync.execute();
    expect(second.indexedDocuments).toBe(0);
    expect(second.indexedChunks).toBe(0);
    expect(second.unchangedDocuments).toBe(1);
    expect(repository.appliedPlans).toHaveLength(2);
    expect(repository.appliedPlans[1]?.lastModifiedUpdates).toEqual([]);
  });

  it('refreshes lastModified on unchanged documents without re-embedding', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    const path = '.opencode/docs/architecture.md';
    const content = '# Architecture\n\nTenant isolation relies on tenantId filtering.\n';
    const firstMtime = '2026-12-30T00:00:00.000Z';
    const secondMtime = '2026-12-31T12:00:00.000Z';
    source.set(path, content, firstMtime);
    const sync = makeSync(source, repository);

    await sync.execute();
    const firstChunkIds = [...repository.chunks.keys()];
    source.set(path, content, secondMtime);
    const result = await sync.execute();

    expect(result.indexedDocuments).toBe(0);
    expect(result.indexedChunks).toBe(0);
    expect(result.unchangedDocuments).toBe(1);
    expect(repository.appliedPlans[1]?.lastModifiedUpdates).toEqual([
      { documentPath: path, lastModified: secondMtime },
    ]);
    expect([...repository.chunks.keys()]).toEqual(firstChunkIds);
    expect(repository.documents.get(path)?.lastModified).toBe(secondMtime);
    expect([...repository.chunks.values()][0]?.lastModified).toBe(secondMtime);
  });

  it('ignores files containing real secrets, reports them in status and never embeds them', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    source.set('.opencode/docs/clean.md', '# Clean\n\nTenant isolation rules.\n');
    source.set(
      '.opencode/docs/leak.md',
      '# Leak\n\nJWT_SECRET=9f8c7d6e5b4a3210fedcba9876543210aaBBccDD\n',
    );
    source.set('.opencode/docs/placeholder.md', '# Placeholder\n\nJWT_SECRET=change-me-in-production\n');

    const result = await makeSync(source, repository).execute();
    expect(result.secretDocuments).toEqual(['.opencode/docs/leak.md']);
    expect(result.ignoredDocuments[0]?.rule).toBe('assignment:JWT_SECRET');
    expect([...repository.chunks.values()].some((chunk) => chunk.documentPath.endsWith('leak.md'))).toBe(false);
    expect([...repository.chunks.values()].some((chunk) => chunk.documentPath.endsWith('placeholder.md'))).toBe(true);
    expect(repository.getStatus).toBeDefined();
    const status = await repository.getStatus();
    expect(status.ignoredDocuments.some((entry) => entry.reason === 'secret-detected')).toBe(true);
  });

  it('removes chunks when a document is deleted or modified', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    const path = '.opencode/docs/architecture.md';
    source.set(path, '# Architecture\n\nTenant isolation.\n');
    await makeSync(source, repository).execute();
    const firstIds = [...repository.chunks.keys()];

    source.set(path, '# Architecture\n\nOutbox atomicity and transactional delivery.\n');
    const updated = await makeSync(source, repository).execute();
    expect(updated.indexedDocuments).toBe(1);
    expect([...repository.chunks.keys()].some((id) => firstIds.includes(id))).toBe(false);

    source.remove(path);
    const removed = await makeSync(source, repository).execute();
    expect(removed.removedDocuments).toBe(1);
    expect(repository.chunks.size).toBe(0);
    expect(repository.documents.size).toBe(0);
  });

  it('aborts before persisting when the index model does not match', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    repository.meta = {
      id: 1,
      embeddingProvider: 'bge-m3',
      embeddingModel: 'BAAI/bge-m3',
      embeddingDimensions: 1024,
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z',
    };
    source.set('.opencode/docs/architecture.md', '# Architecture\n\nTenant isolation.\n');

    await expect(makeSync(source, repository).execute()).rejects.toThrow(
      EmbeddingModelMismatchError,
    );
    expect(repository.appliedPlans).toHaveLength(0);
    expect(repository.chunks.size).toBe(0);
  });
});
