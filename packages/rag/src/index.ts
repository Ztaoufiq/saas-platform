export * from './domain/errors.js';
export * from './domain/document-policy.js';
export * from './domain/knowledge-chunk.js';
export * from './domain/model-governance.js';
export * from './domain/relevance.js';

export * from './application/ports/document-discovery.js';
export * from './application/ports/document-parser.js';
export * from './application/ports/document-reader.js';
export * from './application/ports/embedding-provider.js';
export * from './application/ports/knowledge-repository.js';
export { SECRET_SCANNER } from './application/ports/secret-scanner.js';
export type {
  SecretFinding,
  SecretScanner as SecretScannerPort,
} from './application/ports/secret-scanner.js';
export { SEMANTIC_CHUNKER } from './application/ports/semantic-chunker.js';
export type {
  ChunkMetadata,
  SemanticChunker as SemanticChunkerPort,
} from './application/ports/semantic-chunker.js';

export * from './application/ingestion/sync-knowledge.use-case.js';
export * from './application/ingestion/rebuild-index.use-case.js';
export * from './application/retrieval/retrieve-knowledge.use-case.js';
export * from './application/evaluation/evaluate-retrieval.use-case.js';
export * from './application/evaluation/evaluation-questions.js';

export * from './infrastructure/config/env-file.js';
export * from './infrastructure/config/rag-config.js';
export * from './infrastructure/discovery/git-document-discovery.js';
export * from './infrastructure/discovery/fs-document-reader.js';
export * from './infrastructure/parsing/markdown-parser.js';
export * from './infrastructure/chunking/semantic-chunker.js';
export * from './infrastructure/security/secret-scanner.js';
export * from './infrastructure/embeddings/ollama-embedding.provider.js';
export * from './infrastructure/embeddings/deterministic-embedding.provider.js';
export * from './infrastructure/postgres/rag-ddl.js';
export * from './infrastructure/postgres/pg-knowledge.repository.js';

export * from './interfaces/cli.js';
