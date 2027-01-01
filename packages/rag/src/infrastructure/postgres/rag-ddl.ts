import { assertEmbeddingDimensions } from '../../domain/model-governance.js';

export { assertEmbeddingDimensions };

export const INITIAL_EMBEDDING_DIMENSIONS = 1024;

const SEARCH_VECTOR_EXPRESSION = `to_tsvector(
        'simple',
        coalesce(document_title, '') || ' ' ||
        coalesce(section_title, '') || ' ' ||
        coalesce(title_path_text, '') || ' ' ||
        content
      )`;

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
    title_path_text TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    source_type TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    last_modified TIMESTAMPTZ NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dimensions INTEGER NOT NULL,
    embedding vector(${INITIAL_EMBEDDING_DIMENSIONS}) NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (
      ${SEARCH_VECTOR_EXPRESSION}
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

/**
 * Idempotent migration from the legacy generated `search_vector` expression
 * (which depended on `rag_immutable_array_to_string(title_path, ' ')`)
 * to a native IMMUTABLE expression based on the materialized `title_path_text`.
 * Executed inside the same transaction as RAG_DDL.
 */
export const RAG_SCHEMA_MIGRATIONS: readonly string[] = [
  'ALTER TABLE rag_chunks ADD COLUMN IF NOT EXISTS title_path_text TEXT NOT NULL DEFAULT \'\'',
  `UPDATE rag_chunks
    SET title_path_text = array_to_string(title_path, ' ')
    WHERE title_path_text IS DISTINCT FROM array_to_string(title_path, ' ')`,
  `DO $$
  DECLARE
    current_expression TEXT;
    legacy_function_exists BOOLEAN;
  BEGIN
    SELECT pg_get_expr(ad.adbin, ad.adrelid)
      INTO current_expression
      FROM pg_attribute a
      JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
      WHERE a.attrelid = 'rag_chunks'::regclass
        AND a.attname = 'search_vector'
        AND NOT a.attisdropped;

    SELECT EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'rag_immutable_array_to_string'
        AND pg_get_function_identity_arguments(p.oid) = 'text[], text'
    ) INTO legacy_function_exists;

    IF current_expression IS NULL
       OR current_expression LIKE '%rag_immutable_array_to_string%'
       OR legacy_function_exists THEN
      DROP INDEX IF EXISTS rag_chunks_search_gin;
      ALTER TABLE rag_chunks DROP COLUMN IF EXISTS search_vector;
      ALTER TABLE rag_chunks ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
        ${SEARCH_VECTOR_EXPRESSION}
      ) STORED;
      CREATE INDEX rag_chunks_search_gin ON rag_chunks USING GIN (search_vector);
    END IF;
  END $$`,
  `DO $$
  DECLARE
    target_oid OID;
    other_dependencies INTEGER;
  BEGIN
    SELECT p.oid INTO target_oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'rag_immutable_array_to_string'
      AND pg_get_function_identity_arguments(p.oid) = 'text[], text';

    IF target_oid IS NULL THEN
      RETURN;
    END IF;

    SELECT count(*) INTO other_dependencies
    FROM pg_depend d
    WHERE d.refclassid = 'pg_proc'::regclass
      AND d.refobjid = target_oid
      AND NOT (
        d.classid = 'pg_proc'::regclass
        AND d.objid = target_oid
      );

    IF other_dependencies > 0 THEN
      RAISE EXCEPTION
        'Cannot drop rag_immutable_array_to_string(text[], text): % unexpected dependent object(s)',
        other_dependencies;
    END IF;

    DROP FUNCTION rag_immutable_array_to_string(text[], text);
  END $$`,
];

export function rebuildEmbeddingColumnStatement(dimensions: number): string {
  assertEmbeddingDimensions(dimensions);
  return `ALTER TABLE rag_chunks ALTER COLUMN embedding TYPE vector(${dimensions}) USING NULL::vector(${dimensions})`;
}
