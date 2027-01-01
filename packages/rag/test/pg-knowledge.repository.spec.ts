import {
  PgKnowledgeRepository,
  toVectorLiteral,
} from '../src/infrastructure/postgres/pg-knowledge.repository.js';
import {
  RAG_DDL,
  RAG_SCHEMA_MIGRATIONS,
  rebuildEmbeddingColumnStatement,
} from '../src/infrastructure/postgres/rag-ddl.js';
import type { DocumentWithChunks } from '../src/domain/knowledge-chunk.js';

interface RecordedQuery {
  text: string;
  values?: unknown[];
}

class FakePool {
  readonly queries: RecordedQuery[] = [];
  private rollback = false;

  constructor(private readonly rowSets: Record<string, unknown[]> = {}) {}

  failNextQueries(): void {
    this.rollback = true;
  }

  connect = async () => ({
    query: async <T extends Record<string, unknown>>(text: string, values?: unknown[]) => {
      this.queries.push({ text, values });
      if (this.rollback && text.startsWith('INSERT INTO rag_chunks')) {
        throw new Error('simulated insert failure');
      }
      const key = Object.keys(this.rowSets).find((marker) => text.includes(marker));
      return { rows: (key === undefined ? [] : this.rowSets[key]) as T[] };
    },
    release: () => {},
  });

  async end() {}
}

const document: DocumentWithChunks = {
  documentPath: '.opencode/docs/architecture.md',
  contentHash: 'b'.repeat(64),
  documentTitle: 'Architecture',
  category: 'documentation',
  sourceType: 'documentation',
  lastModified: '2026-12-30T00:00:00.000Z',
  chunks: [
    {
      id: 'chunk-1',
      content: 'tenant isolation rules',
      documentPath: '.opencode/docs/architecture.md',
      documentTitle: 'Architecture',
      sectionTitle: 'Tenants',
      titlePath: ['Architecture', 'Tenants'],
      chunkIndex: 0,
      contentHash: 'b'.repeat(64),
      sourceType: 'documentation',
      lastModified: '2026-12-30T00:00:00.000Z',
      category: 'documentation',
      embeddingModel: 'BAAI/bge-m3',
      embeddingDimensions: 3,
      embedding: [0.1, 0.2, 0.3],
    },
  ],
};

describe('PgKnowledgeRepository', () => {
  it('serializes vectors and validates dimensions', () => {
    expect(toVectorLiteral([0.1, 0.2, 0.3])).toBe('[0.1,0.2,0.3]');
    expect(() => toVectorLiteral([])).toThrow();
    expect(() => toVectorLiteral([0.1, Number.NaN])).toThrow();
    expect(rebuildEmbeddingColumnStatement(768)).toBe(
      'ALTER TABLE rag_chunks ALTER COLUMN embedding TYPE vector(768) USING NULL::vector(768)',
    );
  });

  it('applies sync atomically in a single transaction', async () => {
    const pool = new FakePool();
    const repo = new PgKnowledgeRepository(pool);
    await repo.applySync({
      removedPaths: ['.opencode/docs/old.md'],
      upserts: [document],
      ignored: [{ path: '.opencode/docs/secret.md', reason: 'secret-detected', line: 4, rule: 'openai-secret-key' }],
      lastModifiedUpdates: [
        {
          documentPath: '.opencode/docs/architecture.md',
          lastModified: '2026-12-31T12:00:00.000Z',
        },
      ],
      meta: {
        embeddingProvider: 'bge-m3',
        embeddingModel: 'BAAI/bge-m3',
        embeddingDimensions: 1024,
      },
    });

    expect(pool.queries.map((query) => query.text)).toContain('BEGIN');
    expect(pool.queries.map((query) => query.text)).toContain('COMMIT');
    expect(pool.queries.some((query) => query.text.includes('rag_index_meta'))).toBe(true);
    expect(pool.queries.some((query) => query.text.includes('ANY($1::text[])'))).toBe(true);
    const chunkInsert = pool.queries.find((query) => query.text.startsWith('INSERT INTO rag_chunks'));
    expect(chunkInsert?.text).toContain('title_path_text');
    expect(chunkInsert?.text).toContain('$15::vector');
    expect(chunkInsert?.values?.[6]).toEqual(['Architecture', 'Tenants']);
    expect(chunkInsert?.values?.[7]).toBe('Architecture Tenants');
    expect(pool.queries.some((query) => query.text.includes('rag_ignored_documents'))).toBe(true);
    expect(
      pool.queries.filter((query) => query.text.startsWith('UPDATE rag_documents SET last_modified')),
    ).toHaveLength(1);
    expect(
      pool.queries.filter((query) => query.text.startsWith('UPDATE rag_chunks SET last_modified')),
    ).toHaveLength(1);
  });

  it('targets the native title_path_text schema and migrates legacy expressions idempotently', async () => {
    const targetDdl = RAG_DDL.join('\n');
    const migrations = RAG_SCHEMA_MIGRATIONS.join('\n');

    expect(targetDdl).toContain('title_path_text TEXT NOT NULL DEFAULT \'\'');
    expect(targetDdl).toContain('coalesce(title_path_text, \'\')');
    expect(targetDdl).not.toContain('rag_immutable_array_to_string');
    expect(targetDdl).not.toContain('array_to_string');

    expect(migrations).toContain('pg_get_expr(ad.adbin, ad.adrelid)');
    expect(migrations).toContain("array_to_string(title_path, ' ')");
    expect(migrations).toContain('DROP INDEX IF EXISTS rag_chunks_search_gin');
    expect(migrations).toContain('ALTER TABLE rag_chunks DROP COLUMN IF EXISTS search_vector');
    expect(migrations).toContain('pg_depend');
    expect(migrations).toContain('RAISE EXCEPTION');
    expect(migrations).toContain('DROP FUNCTION rag_immutable_array_to_string(text[], text)');
  });

  it('executes DDL and migrations in a single initialize transaction', async () => {
    const pool = new FakePool();
    const repo = new PgKnowledgeRepository(pool);
    await repo.initialize();

    const texts = pool.queries.map((query) => query.text);
    expect(texts[0]).toBe('BEGIN');
    expect(texts[texts.length - 1]).toBe('COMMIT');
    expect(texts).toHaveLength(RAG_DDL.length + RAG_SCHEMA_MIGRATIONS.length + 2);
    expect(texts.filter((text) => text.includes('title_path_text'))).toHaveLength(4);
  });

  it('rolls back on error', async () => {
    const pool = new FakePool();
    pool.failNextQueries();
    const repo = new PgKnowledgeRepository(pool);
    await expect(
      repo.applySync({
        removedPaths: [],
        upserts: [document],
        ignored: [],
        meta: {
          embeddingProvider: 'bge-m3',
          embeddingModel: 'BAAI/bge-m3',
          embeddingDimensions: 1024,
        },
      }),
    ).rejects.toThrow('simulated insert failure');
    expect(pool.queries.map((query) => query.text)).toContain('ROLLBACK');
    expect(pool.queries.map((query) => query.text)).not.toContain('COMMIT');
  });

  it('builds parameterized hybrid FTS + exact cosine search', async () => {
    const pool = new FakePool({
      'FROM combined': [
        {
          id: 'chunk-1',
          content: 'tenant isolation',
          document_path: '.opencode/docs/architecture.md',
          document_title: 'Architecture',
          section_title: 'Tenants',
          title_path: ['Architecture', 'Tenants'],
          chunk_index: 0,
          content_hash: 'b'.repeat(64),
          last_modified: new Date('2026-12-30T00:00:00.000Z'),
          category: 'documentation',
          source_type: 'documentation',
          embedding_model: 'BAAI/bge-m3',
          lexical_rank: 1,
          lexical_score: 0.5,
          vector_rank: null,
          cosine_distance: null,
        },
      ],
    });
    const repo = new PgKnowledgeRepository(pool);
    const rows = await repo.searchHybrid({
      query: 'tenant isolation',
      queryVector: [0.1, 0.2, 0.3],
      category: 'documentation',
      embeddingModel: 'BAAI/bge-m3',
      candidateLimit: 20,
    });

    const searchQuery = pool.queries[0];
    expect(searchQuery?.text).toContain("websearch_to_tsquery('simple', $1)");
    expect(searchQuery?.text).toContain('ts_rank_cd');
    expect(searchQuery?.text).toContain('(c.embedding <=> $2::vector)');
    expect(searchQuery?.text).not.toContain('hnsw');
    expect(searchQuery?.values).toEqual([
      'tenant isolation',
      '[0.1,0.2,0.3]',
      'documentation',
      'BAAI/bge-m3',
      20,
    ]);
    expect(rows[0]?.lexicalRank).toBe(1);
    expect(rows[0]?.vectorRank).toBeNull();
  });
});
