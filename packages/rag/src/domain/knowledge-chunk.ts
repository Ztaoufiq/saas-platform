import { createHash } from 'node:crypto';
import { EmbeddingVectorError } from './errors.js';

export type DocumentCategory =
  | 'documentation'
  | 'rule'
  | 'workflow'
  | 'scenario'
  | 'skill'
  | 'command';

export interface DiscoveredFile {
  readonly path: string;
  readonly lastModified: string;
}

export interface ParsedBlock {
  readonly kind: 'heading' | 'paragraph' | 'code' | 'table' | 'list';
  readonly text: string;
}

export interface ParsedSection {
  readonly level: number;
  readonly title: string;
  readonly titlePath: readonly string[];
  readonly blocks: readonly ParsedBlock[];
}

export interface ParsedDocument {
  readonly path: string;
  readonly title: string;
  readonly sections: readonly ParsedSection[];
}

export interface ChunkDraft {
  readonly id: string;
  readonly content: string;
  readonly documentPath: string;
  readonly documentTitle: string;
  readonly sectionTitle: string | null;
  readonly titlePath: readonly string[];
  readonly chunkIndex: number;
  readonly contentHash: string;
  readonly sourceType: DocumentCategory;
  readonly lastModified: string;
  readonly category: DocumentCategory;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
}

export interface KnowledgeChunk extends ChunkDraft {
  readonly embedding: readonly number[];
}

export interface DocumentWithChunks {
  readonly documentPath: string;
  readonly contentHash: string;
  readonly documentTitle: string;
  readonly category: DocumentCategory;
  readonly sourceType: DocumentCategory;
  readonly lastModified: string;
  readonly chunks: readonly KnowledgeChunk[];
}

export interface DocumentIndexState {
  readonly documentPath: string;
  readonly contentHash: string;
  readonly chunkCount: number;
  readonly lastModified: string;
}

export interface IndexMeta {
  readonly id: 1;
  readonly embeddingProvider: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface IgnoredDocument {
  readonly path: string;
  readonly reason: 'secret-detected' | 'policy-excluded';
  readonly line?: number;
  readonly rule?: string;
}

export function hashContent(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

export function createChunkId(
  documentPath: string,
  chunkIndex: number,
  content: string,
): string {
  return createHash('sha256')
    .update(`${documentPath}\0${chunkIndex}\0${content}`, 'utf8')
    .digest('hex');
}

export function assertValidEmbeddingVector(
  vector: readonly number[],
  expectedDimensions: number,
): void {
  if (vector.length !== expectedDimensions) {
    throw new EmbeddingVectorError(
      `Embedding vector has ${vector.length} dimensions, expected ${expectedDimensions}.`,
    );
  }
  for (const value of vector) {
    if (!Number.isFinite(value)) {
      throw new EmbeddingVectorError(
        'Embedding vector contains a non-finite value.',
      );
    }
  }
}
