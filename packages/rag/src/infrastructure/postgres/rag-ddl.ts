import { assertEmbeddingDimensions } from '../../domain/model-governance.js';

export { assertEmbeddingDimensions };

export const INITIAL_EMBEDDING_DIMENSIONS = 1024;

export const RAG_DDL: readonly string[] = [
  'CREATE EXTENSION IF NOT EXISTS vector',
  `CREATE TABLE IF NOT EXISTS rag_index_meta (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    embedding_provider TEXT NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dimensions INTEGER NOT NULL CHECK (embedding_dimensions > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS rag_documents (
    document_path TEXT PRIMARY KEY,
    content_hash TEXT NOT NULL,
    document_title TEXT NOT NULL,
    category TEXT NOT NULL,
    source_type TEXT NOT NULL,
    last_modified TIMESTAMPTZ NOT NULL,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    indexed_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS rag_chunks (
    id TEXT PRIMARY KEY,
    document_path TEXT NOT NULL REFERENCES rag_documents(document_path) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    document_title TEXT NOT NULL,
    section_title TEXT,
    title_path TEXT[] NOT NULL DEFAULT '{}',
    category TEXT NOT NULL,
    source_type TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    last_modified TIMESTAMPTZ NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dimensions INTEGER NOT NULL,
    embedding vector(${INITIAL_EMBEDDING_DIMENSIONS}) NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (
      to_tsvector(
        'simple',
        coalesce(document_title, '') || ' ' ||
        coalesce(section_title, '') || ' ' ||
        coalesce(array_to_string(title_path, ' '), '') || ' ' ||
        content
      )
    ) STORED,
    UNIQUE (document_path, chunk_index)
  )`,
  'CREATE INDEX IF NOT EXISTS rag_chunks_search_gin ON rag_chunks USING GIN (search_vector)',
  'CREATE INDEX IF NOT EXISTS rag_chunks_document_path_idx ON rag_chunks (document_path)',
  'CREATE INDEX IF NOT EXISTS rag_chunks_metadata_idx ON rag_chunks (category, source_type, embedding_model)',
  `CREATE TABLE IF NOT EXISTS rag_ignored_documents (
    path TEXT PRIMARY KEY,
    reason TEXT NOT NULL,
    line INTEGER,
    rule TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
];

export function rebuildEmbeddingColumnStatement(dimensions: number): string {
  assertEmbeddingDimensions(dimensions);
  return `ALTER TABLE rag_chunks ALTER COLUMN embedding TYPE vector(${dimensions}) USING NULL::vector(${dimensions})`;
}
