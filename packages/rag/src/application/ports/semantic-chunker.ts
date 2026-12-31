import type {
  ChunkDraft,
  DocumentCategory,
  ParsedDocument,
} from '../../domain/knowledge-chunk.js';

export interface ChunkMetadata {
  readonly contentHash: string;
  readonly lastModified: string;
  readonly category: DocumentCategory;
  readonly sourceType: DocumentCategory;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
}

export interface SemanticChunker {
  chunk(document: ParsedDocument, metadata: ChunkMetadata): readonly ChunkDraft[];
}

export const SEMANTIC_CHUNKER = Symbol('RAG_SEMANTIC_CHUNKER');
