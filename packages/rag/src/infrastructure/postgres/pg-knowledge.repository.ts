import pg from 'pg';
import type {
  HybridQuery,
  KnowledgeRepository,
  KnowledgeStatus,
  SyncPlan,
} from '../../application/ports/knowledge-repository.js';
import { assertValidEmbeddingVector } from '../../domain/knowledge-chunk.js';
import type {
  DocumentIndexState,
  IgnoredDocument,
  IndexMeta,
} from '../../domain/knowledge-chunk.js';
import type { HybridSearchRow } from '../../domain/relevance.js';
import {
  RAG_DDL,
  RAG_SCHEMA_MIGRATIONS,
  rebuildEmbeddingColumnStatement,
} from './rag-ddl.js';

interface Queryable {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

interface PoolConnection extends Queryable {
  release(): void;
}

interface ConnectionPool {
  connect(): Promise<PoolConnection>;
  end(): Promise<void>;
}

export function toVectorLiteral(vector: readonly number[]): string {
  if (vector.length === 0) {
    throw new Error('Cannot serialize an empty embedding vector.');
  }
  assertValidEmbeddingVector(vector, vector.length);
  return `[${vector.join(',')}]`;
}

export function createPgPool(connectionString: string, maxConnections = 3): ConnectionPool {
  return new pg.Pool({
    connectionString,
    max: maxConnections,
    connectionTimeoutMillis: 5000,
  });
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return Number(value);
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const inner = trimmed.slice(1, -1);
      return inner.length === 0 ? [] : inner.split(',').map((item) => item.replace(/^"|"$/g, ''));
    }
  }
  return [];
}

export class PgKnowledgeRepository implements KnowledgeRepository {
  constructor(private readonly pool: ConnectionPool) {}

  static fromDatabaseUrl(databaseUrl: string): PgKnowledgeRepository {
    return new PgKnowledgeRepository(createPgPool(databaseUrl));
  }

  async initialize(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const statement of RAG_DDL) {
        await client.query(statement);
      }
      for (const statement of RAG_SCHEMA_MIGRATIONS) {
        await client.query(statement);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private static async readMeta(client: PoolConnection): Promise<IndexMeta | null> {
    const result = await client.query<{
      id: number;
      embedding_provider: string;
      embedding_model: string;
      embedding_dimensions: number;
      created_at: unknown;
      updated_at: unknown;
    }>('SELECT * FROM rag_index_meta WHERE id = 1');
    const row = result.rows[0];
    if (row === undefined) {
      return null;
    }
    return {
      id: 1,
      embeddingProvider: row.embedding_provider,
      embeddingModel: row.embedding_model,
      embeddingDimensions: Number(row.embedding_dimensions),
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
    };
  }

  private static async readDocumentStates(
    client: PoolConnection,
  ): Promise<readonly DocumentIndexState[]> {
    const result = await client.query<{
      document_path: string;
      content_hash: string;
      chunk_count: number;
      last_modified: unknown;
    }>(
      'SELECT document_path, content_hash, chunk_count, last_modified FROM rag_documents ORDER BY document_path',
    );
    return result.rows.map((row) => ({
      documentPath: row.document_path,
      contentHash: row.content_hash,
      chunkCount: Number(row.chunk_count),
      lastModified: toIso(row.last_modified),
    }));
  }

  private static async readIgnored(
    client: PoolConnection,
  ): Promise<readonly IgnoredDocument[]> {
    const result = await client.query<{
      path: string;
      reason: string;
      line: number | null;
      rule: string | null;
    }>('SELECT path, reason, line, rule FROM rag_ignored_documents ORDER BY path');
    return result.rows.map((row) => ({
      path: row.path,
      reason: row.reason === 'secret-detected' ? 'secret-detected' : 'policy-excluded',
      ...(row.line === null ? {} : { line: Number(row.line) }),
      ...(row.rule === null ? {} : { rule: row.rule }),
    }));
  }

  async getMeta(): Promise<IndexMeta | null> {
    const client = await this.pool.connect();
    try {
      return await PgKnowledgeRepository.readMeta(client);
    } finally {
      client.release();
    }
  }

  async getDocumentStates(): Promise<readonly DocumentIndexState[]> {
    const client = await this.pool.connect();
    try {
      return await PgKnowledgeRepository.readDocumentStates(client);
    } finally {
      client.release();
    }
  }

  async getIgnoredDocuments(): Promise<readonly IgnoredDocument[]> {
    const client = await this.pool.connect();
    try {
      return await PgKnowledgeRepository.readIgnored(client);
    } finally {
      client.release();
    }
  }

  async getStatus(): Promise<KnowledgeStatus> {
    const client = await this.pool.connect();
    try {
      const meta = await PgKnowledgeRepository.readMeta(client);
      const documents = await PgKnowledgeRepository.readDocumentStates(client);
      const ignored = await PgKnowledgeRepository.readIgnored(client);
      const countResult = await client.query<{ chunk_count: string }>(
        'SELECT count(*)::text AS chunk_count FROM rag_chunks',
      );
      return {
        meta,
        documentCount: documents.length,
        chunkCount: Number(countResult.rows[0]?.chunk_count ?? 0),
        ignoredDocuments: ignored,
        documents,
      };
    } finally {
      client.release();
    }
  }

  async applySync(plan: SyncPlan): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        'INSERT INTO rag_index_meta (id, embedding_provider, embedding_model, embedding_dimensions) VALUES (1, $1, $2, $3) ' +
          'ON CONFLICT (id) DO UPDATE SET embedding_provider = EXCLUDED.embedding_provider, ' +
          'embedding_model = EXCLUDED.embedding_model, ' +
          'embedding_dimensions = EXCLUDED.embedding_dimensions, updated_at = now()',
        [
          plan.meta.embeddingProvider,
          plan.meta.embeddingModel,
          plan.meta.embeddingDimensions,
        ],
      );

      if (plan.removedPaths.length > 0) {
        await client.query(
          'DELETE FROM rag_documents WHERE document_path = ANY($1::text[])',
          [[...plan.removedPaths]],
        );
      }

      for (const document of plan.upserts) {
        await client.query('DELETE FROM rag_documents WHERE document_path = $1', [
          document.documentPath,
        ]);
        await client.query(
          'INSERT INTO rag_documents ' +
            '(document_path, content_hash, document_title, category, source_type, last_modified, chunk_count) ' +
            'VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [
            document.documentPath,
            document.contentHash,
            document.documentTitle,
            document.category,
            document.sourceType,
            document.lastModified,
            document.chunks.length,
          ],
        );

        for (const chunk of document.chunks) {
          await client.query(
            'INSERT INTO rag_chunks ' +
              '(id, document_path, chunk_index, content, document_title, section_title, title_path, title_path_text, ' +
              'category, source_type, content_hash, last_modified, embedding_model, embedding_dimensions, embedding) ' +
              'VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::vector)',
            [
              chunk.id,
              document.documentPath,
              chunk.chunkIndex,
              chunk.content,
              chunk.documentTitle,
              chunk.sectionTitle,
              [...chunk.titlePath],
              chunk.titlePath.join(' '),
              chunk.category,
              chunk.sourceType,
              chunk.contentHash,
              chunk.lastModified,
              chunk.embeddingModel,
              chunk.embeddingDimensions,
              toVectorLiteral(chunk.embedding),
            ],
          );
        }
      }

      for (const update of plan.lastModifiedUpdates ?? []) {
        await client.query(
          'UPDATE rag_documents SET last_modified = $2 WHERE document_path = $1',
          [update.documentPath, update.lastModified],
        );
        await client.query(
          'UPDATE rag_chunks SET last_modified = $2 WHERE document_path = $1',
          [update.documentPath, update.lastModified],
        );
      }

      await client.query('DELETE FROM rag_ignored_documents');
      for (const ignored of plan.ignored) {
        await client.query(
          'INSERT INTO rag_ignored_documents (path, reason, line, rule) VALUES ($1, $2, $3, $4)',
          [ignored.path, ignored.reason, ignored.line ?? null, ignored.rule ?? null],
        );
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async resetIndex(embeddingDimensions: number): Promise<void> {
    const statement = rebuildEmbeddingColumnStatement(embeddingDimensions);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'TRUNCATE TABLE rag_chunks, rag_documents, rag_index_meta, rag_ignored_documents',
      );
      await client.query(statement);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async searchHybrid(query: HybridQuery): Promise<readonly HybridSearchRow[]> {
    if (!Number.isInteger(query.candidateLimit) || query.candidateLimit < 1) {
      throw new Error('Invalid candidateLimit.');
    }
    const values: unknown[] = [query.query, toVectorLiteral(query.queryVector)];
    const lexicalFilters: string[] = [
      "c.search_vector @@ websearch_to_tsquery('simple', $1)",
    ];
    const semanticFilters: string[] = [];

    const addFilter = (column: string, value: string | undefined): void => {
      if (value === undefined) {
        return;
      }
      values.push(value);
      const placeholder = `$${values.length}`;
      lexicalFilters.push(`c.${column} = ${placeholder}`);
      semanticFilters.push(`c.${column} = ${placeholder}`);
    };

    addFilter('category', query.category);
    addFilter('document_path', query.documentPath);
    addFilter('source_type', query.sourceType);
    addFilter('embedding_model', query.embeddingModel);

    values.push(query.candidateLimit);
    const limitPlaceholder = `$${values.length}`;

    const commonColumns =
      'c.id, c.content, c.document_path, c.document_title, c.section_title, ' +
      'c.title_path, c.chunk_index, c.content_hash, c.last_modified, ' +
      'c.category, c.source_type, c.embedding_model';

    const sql = `
      WITH lexical AS (
        SELECT ${commonColumns},
          ts_rank_cd(c.search_vector, websearch_to_tsquery('simple', $1)) AS lexical_score,
          ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(c.search_vector, websearch_to_tsquery('simple', $1)) DESC, c.id
          ) AS lexical_rank
        FROM rag_chunks c
        WHERE ${lexicalFilters.join(' AND ')}
        ORDER BY lexical_score DESC, c.id
        LIMIT ${limitPlaceholder}
      ),
      semantic AS (
        SELECT c.id,
          (c.embedding <=> $2::vector) AS cosine_distance,
          ROW_NUMBER() OVER (ORDER BY c.embedding <=> $2::vector, c.id) AS vector_rank
        FROM rag_chunks c
        WHERE 1 = 1 ${semanticFilters.length > 0 ? `AND ${semanticFilters.join(' AND ')}` : ''}
        ORDER BY cosine_distance, c.id
        LIMIT ${limitPlaceholder}
      ),
      combined AS (
        SELECT id FROM lexical UNION SELECT id FROM semantic
      )
      SELECT ${commonColumns},
        l.lexical_rank::int AS lexical_rank,
        l.lexical_score::float8 AS lexical_score,
        s.vector_rank::int AS vector_rank,
        s.cosine_distance::float8 AS cosine_distance
      FROM combined
      JOIN rag_chunks c ON c.id = combined.id
      LEFT JOIN lexical l ON l.id = combined.id
      LEFT JOIN semantic s ON s.id = combined.id
    `;

    const client = await this.pool.connect();
    try {
      const result = await client.query<Record<string, unknown>>(sql, values);
      return result.rows.map((row) => ({
        id: String(row.id),
        content: String(row.content),
        documentPath: String(row.document_path),
        documentTitle: String(row.document_title),
        sectionTitle: row.section_title === null || row.section_title === undefined
          ? null
          : String(row.section_title),
        titlePath: toStringArray(row.title_path),
        chunkIndex: Number(row.chunk_index),
        contentHash: String(row.content_hash),
        lastModified: toIso(row.last_modified),
        category: String(row.category),
        sourceType: String(row.source_type),
        embeddingModel: String(row.embedding_model),
        lexicalRank: toNullableNumber(row.lexical_rank),
        lexicalScore: toNullableNumber(row.lexical_score),
        vectorRank: toNullableNumber(row.vector_rank),
        cosineDistance: toNullableNumber(row.cosine_distance),
      }));
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
