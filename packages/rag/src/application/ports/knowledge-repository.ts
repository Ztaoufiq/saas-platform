import type {
  DocumentIndexState,
  DocumentWithChunks,
  IgnoredDocument,
  IndexMeta,
} from '../../domain/knowledge-chunk.js';
import type { HybridSearchRow } from '../../domain/relevance.js';

export interface HybridQuery {
  readonly query: string;
  readonly queryVector: readonly number[];
  readonly category?: string;
  readonly documentPath?: string;
  readonly sourceType?: string;
  readonly embeddingModel?: string;
  readonly candidateLimit: number;
}

export interface DocumentLastModifiedUpdate {
  readonly documentPath: string;
  readonly lastModified: string;
}

export interface SyncPlan {
  readonly removedPaths: readonly string[];
  readonly upserts: readonly DocumentWithChunks[];
  readonly ignored: readonly IgnoredDocument[];
  readonly lastModifiedUpdates?: readonly DocumentLastModifiedUpdate[];
  readonly meta: {
    readonly embeddingProvider: string;
    readonly embeddingModel: string;
    readonly embeddingDimensions: number;
  };
}

export interface KnowledgeStatus {
  readonly meta: IndexMeta | null;
  readonly documentCount: number;
  readonly chunkCount: number;
  readonly ignoredDocuments: readonly IgnoredDocument[];
  readonly documents: readonly DocumentIndexState[];
}

export interface KnowledgeRepository {
  initialize(): Promise<void>;
  getMeta(): Promise<IndexMeta | null>;
  getDocumentStates(): Promise<readonly DocumentIndexState[]>;
  getIgnoredDocuments(): Promise<readonly IgnoredDocument[]>;
  getStatus(): Promise<KnowledgeStatus>;
  applySync(plan: SyncPlan): Promise<void>;
  resetIndex(embeddingDimensions: number): Promise<void>;
  searchHybrid(query: HybridQuery): Promise<readonly HybridSearchRow[]>;
}

export const KNOWLEDGE_REPOSITORY = Symbol('RAG_KNOWLEDGE_REPOSITORY');
