import { EvaluateRetrievalUseCase } from '../src/application/evaluation/evaluate-retrieval.use-case.js';
import { EVALUATION_QUESTIONS } from './evaluation-questions.js';
import { RetrieveKnowledgeUseCase } from '../src/application/retrieval/retrieve-knowledge.use-case.js';
import type { RelevanceThresholds } from '../src/domain/relevance.js';
import {
  InMemoryDocumentSource,
  InMemoryKnowledgeRepository,
  StubEmbeddingProvider,
} from './fakes.js';
import { MarkdownParser } from '../src/infrastructure/parsing/markdown-parser.js';
import { SemanticChunker } from '../src/infrastructure/chunking/semantic-chunker.js';
import { SecretScanner } from '../src/infrastructure/security/secret-scanner.js';
import { SyncKnowledgeUseCase } from '../src/application/ingestion/sync-knowledge.use-case.js';

const thresholds: RelevanceThresholds = {
  topK: 5,
  rrfK: 60,
  minRrfScore: 0.008,
  minCosineSimilarity: 0.05,
  minLexicalCoverage: 0.2,
  minMargin: 0.001,
};

describe('EvaluateRetrievalUseCase', () => {
  it('defines a reference set of 25 to 40 questions including abstention cases', () => {
    expect(EVALUATION_QUESTIONS.length).toBeGreaterThanOrEqual(25);
    expect(EVALUATION_QUESTIONS.length).toBeLessThanOrEqual(40);
    const noAnswer = EVALUATION_QUESTIONS.filter((question) => question.mustReturnEmpty === true);
    expect(noAnswer.length).toBeGreaterThanOrEqual(4);
    const categories = new Set(EVALUATION_QUESTIONS.map((q) => q.id.split('-')[0]));
    for (const required of ['exact', 'semantic', 'technical', 'multi', 'ambiguous', 'noanswer']) {
      expect(categories.has(required)).toBe(true);
    }
  });

  it('computes Recall@K, Precision@K, MRR, provenance and abstention', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    const provider = new StubEmbeddingProvider();
    source.set(
      '.opencode/docs/architecture.md',
      '# Architecture\n\nTenant isolation relies on tenantId filtering in repositories.\n',
    );
    const sync = new SyncKnowledgeUseCase({
      discovery: source,
      reader: source,
      parser: new MarkdownParser(),
      chunker: new SemanticChunker({ maxTokens: 160, overlapTokens: 20 }),
      secretScanner: new SecretScanner(),
      embeddingProvider: provider,
      repository,
    });
    await sync.execute();

    const retrieve = new RetrieveKnowledgeUseCase({
      embeddingProvider: provider,
      repository,
      thresholds,
    });
    const evaluate = new EvaluateRetrievalUseCase({
      retrieve,
      repository,
      discovery: source,
      reader: source,
      embeddingProvider: provider,
      questions: [
        {
          id: 'relevant',
          query: 'tenant isolation tenantId',
          expectedDocumentPaths: ['.opencode/docs/architecture.md'],
        },
        {
          id: 'no-answer',
          query: 'saffron risotto recipe',
          expectedDocumentPaths: [],
          mustReturnEmpty: true,
        },
      ],
    });

    const report = await evaluate.execute();
    expect(report.questionCount).toBe(2);
    expect(report.questions[0]?.recallAtK).toBe(1);
    expect(report.questions[0]?.precisionAtK).toBe(1);
    expect(report.questions[0]?.mrr).toBe(1);
    expect(report.questions[0]?.provenanceValid).toBe(true);
    expect(report.questions[1]?.passed).toBe(true);
    expect(report.abstainedEmptyCount).toBe(1);
    expect(report.integrity.staleDocuments).toEqual([]);
    expect(report.integrity.indexedDeletedPaths).toEqual([]);
  });

  it('detects modified and deleted indexed documents in integrity checks', async () => {
    const source = new InMemoryDocumentSource();
    const repository = new InMemoryKnowledgeRepository();
    const provider = new StubEmbeddingProvider();
    const path = '.opencode/docs/architecture.md';
    source.set(path, '# Architecture\n\nTenant isolation.\n');
    await new SyncKnowledgeUseCase({
      discovery: source,
      reader: source,
      parser: new MarkdownParser(),
      chunker: new SemanticChunker({ maxTokens: 160, overlapTokens: 20 }),
      secretScanner: new SecretScanner(),
      embeddingProvider: provider,
      repository,
    }).execute();

    source.set(path, '# Architecture\n\nOutbox atomicity.\n');
    const retrieve = new RetrieveKnowledgeUseCase({
      embeddingProvider: provider,
      repository,
      thresholds,
    });
    const evaluate = new EvaluateRetrievalUseCase({
      retrieve,
      repository,
      discovery: source,
      reader: source,
      embeddingProvider: provider,
      questions: [],
    });
    expect((await evaluate.execute()).integrity.staleDocuments).toEqual([path]);

    source.remove(path);
    expect((await evaluate.execute()).integrity.indexedDeletedPaths).toEqual([path]);
  });
});
