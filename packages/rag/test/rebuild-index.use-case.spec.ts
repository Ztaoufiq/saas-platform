import { RebuildIndexUseCase } from '../src/application/ingestion/rebuild-index.use-case.js';
import {
  InMemoryDocumentSource,
  InMemoryKnowledgeRepository,
  StubEmbeddingProvider,
} from './fakes.js';
import { SyncKnowledgeUseCase } from '../src/application/ingestion/sync-knowledge.use-case.js';
import { MarkdownParser } from '../src/infrastructure/parsing/markdown-parser.js';
import { SemanticChunker } from '../src/infrastructure/chunking/semantic-chunker.js';
import { SecretScanner } from '../src/infrastructure/security/secret-scanner.js';

describe('RebuildIndexUseCase', () => {
  it('resets chunks and meta with the current dimensions then reindexes fully', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    const provider = new StubEmbeddingProvider();
    source.set('.opencode/docs/architecture.md', '# Architecture\n\nTenant isolation.\n');
    const sync = new SyncKnowledgeUseCase({
      discovery: source,
      reader: source,
      parser: new MarkdownParser(),
      chunker: new SemanticChunker({ maxTokens: 160, overlapTokens: 30 }),
      secretScanner: new SecretScanner(),
      embeddingProvider: provider,
      repository,
    });

    await sync.execute();
    const result = await new RebuildIndexUseCase({
      repository,
      embeddingProvider: provider,
      sync,
    }).execute();

    expect(repository.resetDimensions).toEqual([768]);
    expect(result.indexedDocuments).toBe(1);
    expect(result.indexedChunks).toBeGreaterThan(0);
    expect(repository.meta?.embeddingDimensions).toBe(768);
  });
});
