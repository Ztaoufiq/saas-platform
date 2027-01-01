import pg from 'pg';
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
import { resolveE2eDatabaseUrl } from './e2e-database-url.js';
import { InMemoryDocumentSource } from './fakes.js';

const databaseUrl = resolveE2eDatabaseUrl(process.env.RAG_DATABASE_URL);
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

describeIf('RAG title_path_text migration on PostgreSQL', () => {
  const url = databaseUrl as string;
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const repository = PgKnowledgeRepository.fromDatabaseUrl(url);

  const query = async <T extends Record<string, unknown>>(
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> => (await pool.query<T>(text, values)).rows;

  const schemaState = async () => {
    const [catalog] = await query<{
      title_path_text_type: string | null;
      generation_expression: string | null;
      gin_index: boolean;
      legacy_function: boolean;
      backfill_mismatches: number;
      null_search_vectors: number;
      documents: number;
      chunks: number;
      orphan_chunks: number;
      chunk_count_mismatches: number;
      data_checksum: string;
      embedding_checksum: string;
    }>(`
      SELECT
        (SELECT atttypid::regtype::text FROM pg_attribute
          WHERE attrelid = 'rag_chunks'::regclass AND attname = 'title_path_text' AND NOT attisdropped) AS title_path_text_type,
        (SELECT pg_get_expr(ad.adbin, ad.adrelid) FROM pg_attribute a
          JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
          WHERE a.attrelid = 'rag_chunks'::regclass AND a.attname = 'search_vector' AND NOT a.attisdropped) AS generation_expression,
        EXISTS (SELECT 1 FROM pg_indexes
          WHERE tablename = 'rag_chunks' AND indexname = 'rag_chunks_search_gin'
            AND indexdef ILIKE '%USING gin (search_vector)%') AS gin_index,
        EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname = 'rag_immutable_array_to_string') AS legacy_function,
        (SELECT count(*)::int FROM rag_chunks
          WHERE title_path_text IS DISTINCT FROM array_to_string(title_path, ' ')) AS backfill_mismatches,
        (SELECT count(*)::int FROM rag_chunks WHERE search_vector IS NULL) AS null_search_vectors,
        (SELECT count(*)::int FROM rag_documents) AS documents,
        (SELECT count(*)::int FROM rag_chunks) AS chunks,
        (SELECT count(*)::int FROM rag_chunks c
          WHERE NOT EXISTS (SELECT 1 FROM rag_documents d WHERE d.document_path = c.document_path)) AS orphan_chunks,
        (SELECT count(*)::int FROM rag_documents d
          WHERE d.chunk_count <> (SELECT count(*)::int FROM rag_chunks c WHERE c.document_path = d.document_path)) AS chunk_count_mismatches,
        (SELECT md5(string_agg(c.id || ':' || c.document_path || ':' || c.chunk_index || ':' ||
          c.content_hash || ':' || c.embedding_model || ':' || c.embedding_dimensions || ':' ||
          c.content || ':' || c.embedding::text, '|' ORDER BY c.id)) FROM rag_chunks c) AS data_checksum,
        (SELECT md5(string_agg(c.id || ':' || c.embedding::text, '|' ORDER BY c.id)) FROM rag_chunks c) AS embedding_checksum
    `);
    return catalog as NonNullable<typeof catalog>;
  };

  const seedPath = '.opencode/rules/title-path-migration-seed.md';
  let sync: SyncKnowledgeUseCase;
  let source: InMemoryDocumentSource;

  beforeAll(async () => {
    await repository.initialize();
    source = new InMemoryDocumentSource();
    source.set(
      seedPath,
      '# SeedHeading\n\n## SeedSection\n\nSeed body for title path migration.\n',
    );
    sync = new SyncKnowledgeUseCase({
      discovery: source,
      reader: source,
      parser: new MarkdownParser(),
      chunker: new SemanticChunker({ maxTokens: 200, overlapTokens: 40 }),
      secretScanner: new SecretScanner(),
      embeddingProvider: new DeterministicEmbeddingProvider(),
      repository,
    });
    await sync.execute();
  });

  afterAll(async () => {
    source.remove(seedPath);
    await sync.execute();
    await repository.close();
    await pool.end();
  });

  it('migrates an already initialized DB from the legacy generated expression without touching data', async () => {
    const seeded = await query<{ title_path: string[] }>(
      'SELECT title_path FROM rag_chunks WHERE document_path = $1',
      [seedPath],
    );
    expect(seeded.length).toBeGreaterThan(0);
    expect(seeded.some((row) => row.title_path.length > 0)).toBe(true);

    await query(`
      BEGIN;
      DROP INDEX IF EXISTS rag_chunks_search_gin;
      ALTER TABLE rag_chunks DROP COLUMN IF EXISTS search_vector;
      CREATE OR REPLACE FUNCTION rag_immutable_array_to_string(text[], text)
        RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
        AS $$ SELECT array_to_string($1, $2) $$;
      ALTER TABLE rag_chunks ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
        to_tsvector('simple',
          coalesce(document_title, '') || ' ' ||
          coalesce(section_title, '') || ' ' ||
          coalesce(rag_immutable_array_to_string(title_path, ' '), '') || ' ' ||
          content)
      ) STORED;
      CREATE INDEX rag_chunks_search_gin ON rag_chunks USING GIN (search_vector);
      UPDATE rag_chunks SET title_path_text = '';
      COMMIT;
    `);
    const before = await schemaState();
    expect(before.generation_expression).toContain('rag_immutable_array_to_string');
    expect(before.legacy_function).toBe(true);
    expect(before.backfill_mismatches).toBeGreaterThan(0);

    await repository.initialize();
    const after = await schemaState();

    expect(after.title_path_text_type).toBe('text');
    expect(after.generation_expression).toContain('title_path_text');
    expect(after.generation_expression).not.toContain('rag_immutable_array_to_string');
    expect(after.gin_index).toBe(true);
    expect(after.legacy_function).toBe(false);
    expect(after.backfill_mismatches).toBe(0);
    expect(after.null_search_vectors).toBe(0);
    expect(after.documents).toBe(before.documents);
    expect(after.chunks).toBe(before.chunks);
    expect(after.orphan_chunks).toBe(0);
    expect(after.chunk_count_mismatches).toBe(0);
    expect(after.data_checksum).toBe(before.data_checksum);
    expect(after.embedding_checksum).toBe(before.embedding_checksum);
  });

  it('is idempotent on a second initialize() without rebuilding search_vector or backfilling', async () => {
    const before = await schemaState();
    await repository.initialize();
    const after = await schemaState();

    expect(after.generation_expression).toBe(before.generation_expression);
    expect(after.gin_index).toBe(true);
    expect(after.legacy_function).toBe(false);
    expect(after.backfill_mismatches).toBe(0);
    expect(after.data_checksum).toBe(before.data_checksum);
  });

  it('updates title_path_text and search_vector on incremental document replacement with a different title_path', async () => {
    const provider = new DeterministicEmbeddingProvider();
    const source = new InMemoryDocumentSource();
    const sync = new SyncKnowledgeUseCase({
      discovery: source,
      reader: source,
      parser: new MarkdownParser(),
      chunker: new SemanticChunker({ maxTokens: 200, overlapTokens: 40 }),
      secretScanner: new SecretScanner(),
      embeddingProvider: provider,
      repository,
    });
    const path = '.opencode/rules/title-path-migration.md';
    source.set(path, '# ZephyrAnvil\n\n## FirstSection\n\nBody text for title path migration.\n');
    await sync.execute();

    const first = await query<{ title_path: string[]; title_path_text: string; fts: boolean }>(
      `SELECT title_path, title_path_text,
              (search_vector @@ websearch_to_tsquery('simple', 'ZephyrAnvil')) AS fts
       FROM rag_chunks WHERE document_path = $1`,
      [path],
    );
    expect(first.length).toBeGreaterThan(0);
    expect(first[0]?.title_path_text).toBe(first[0]?.title_path.join(' '));
    expect(first[0]?.fts).toBe(true);

    source.set(path, '# QuartzBeacon\n\n## SecondSection\n\nBody text for title path migration.\n');
    await sync.execute();

    const second = await query<{ title_path: string[]; title_path_text: string; fts_new: boolean; fts_old: boolean }>(
      `SELECT title_path, title_path_text,
              (search_vector @@ websearch_to_tsquery('simple', 'QuartzBeacon SecondSection')) AS fts_new,
              (search_vector @@ websearch_to_tsquery('simple', 'ZephyrAnvil FirstSection')) AS fts_old
       FROM rag_chunks WHERE document_path = $1`,
      [path],
    );
    expect(second.length).toBe(first.length);
    expect(second.every((row) => row.title_path_text === row.title_path.join(' '))).toBe(true);
    expect(second.every((row) => row.fts_new)).toBe(true);
    expect(second.every((row) => !row.fts_old)).toBe(true);

    const hits = await repository.searchHybrid({
      query: 'QuartzBeacon SecondSection',
      queryVector: [1, ...Array<number>(767).fill(0)],
      candidateLimit: 20,
    });
    expect(hits.some((hit) => hit.documentPath === path)).toBe(true);

    source.remove(path);
    await sync.execute();
  });
});
