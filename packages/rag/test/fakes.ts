import type {
  DocumentLastModifiedUpdate,
  HybridQuery,
  KnowledgeRepository,
  KnowledgeStatus,
  SyncPlan,
} from '../src/application/ports/knowledge-repository.js';
import type { DocumentDiscovery } from '../src/application/ports/document-discovery.js';
import type { DocumentReader } from '../src/application/ports/document-reader.js';
import type { EmbeddingProvider } from '../src/application/ports/embedding-provider.js';
import { tokenize, type HybridSearchRow } from '../src/domain/relevance.js';
import type {
  DiscoveredFile,
  DocumentIndexState,
  IgnoredDocument,
  IndexMeta,
  KnowledgeChunk,
} from '../src/domain/knowledge-chunk.js';
import { DETERMINISTIC_MODEL_SPEC } from '../src/infrastructure/embeddings/deterministic-embedding.provider.js';

export class InMemoryDocumentSource implements DocumentDiscovery, DocumentReader {
  readonly files = new Map<string, { content: string; lastModified: string }>();

  set(path: string, content: string, lastModified = '2026-12-30T00:00:00.000Z'): void {
    this.files.set(path, { content, lastModified });
  }

  remove(path: string): void {
    this.files.delete(path);
  }

  async discover(): Promise<readonly DiscoveredFile[]> {
    return [...this.files.entries()]
      .map(([path, entry]) => ({ path, lastModified: entry.lastModified }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async read(path: string): Promise<string> {
    const entry = this.files.get(path);
    if (entry === undefined) {
      throw new Error(`File not found: ${path}`);
    }
    return entry.content;
  }
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}

export class InMemoryKnowledgeRepository implements KnowledgeRepository {
  meta: IndexMeta | null = null;
  readonly documents = new Map<string, DocumentIndexState>();
  readonly chunks = new Map<string, KnowledgeChunk>();
  ignored: IgnoredDocument[] = [];
  appliedPlans: SyncPlan[] = [];
  resetDimensions: number[] = [];

  async initialize(): Promise<void> {}

  async getMeta(): Promise<IndexMeta | null> {
    return this.meta;
  }

  async getDocumentStates(): Promise<readonly DocumentIndexState[]> {
    return [...this.documents.values()];
  }

  async getIgnoredDocuments(): Promise<readonly IgnoredDocument[]> {
    return this.ignored;
  }

  async getStatus(): Promise<KnowledgeStatus> {
    return {
      meta: this.meta,
      documentCount: this.documents.size,
      chunkCount: this.chunks.size,
      ignoredDocuments: this.ignored,
      documents: [...this.documents.values()],
    };
  }

  async applySync(plan: SyncPlan): Promise<void> {
    this.appliedPlans.push(plan);
    const now = new Date().toISOString();
    this.meta = {
      id: 1,
      embeddingProvider: plan.meta.embeddingProvider,
      embeddingModel: plan.meta.embeddingModel,
      embeddingDimensions: plan.meta.embeddingDimensions,
      createdAt: this.meta?.createdAt ?? now,
      updatedAt: now,
    };
    for (const path of plan.removedPaths) {
      this.documents.delete(path);
      for (const [id, chunk] of this.chunks) {
        if (chunk.documentPath === path) {
          this.chunks.delete(id);
        }
      }
    }
    for (const document of plan.upserts) {
      for (const [id, chunk] of this.chunks) {
        if (chunk.documentPath === document.documentPath) {
          this.chunks.delete(id);
        }
      }
      this.documents.set(document.documentPath, {
        documentPath: document.documentPath,
        contentHash: document.contentHash,
        chunkCount: document.chunks.length,
        lastModified: document.lastModified,
      });
      for (const chunk of document.chunks) {
        this.chunks.set(chunk.id, chunk);
      }
    }
    this.ignored = [...plan.ignored];
    this.applyLastModifiedUpdates(plan.lastModifiedUpdates ?? []);
  }

  private applyLastModifiedUpdates(updates: readonly DocumentLastModifiedUpdate[]): void {
    for (const update of updates) {
      const state = this.documents.get(update.documentPath);
      if (state !== undefined) {
        this.documents.set(update.documentPath, {
          ...state,
          lastModified: update.lastModified,
        });
      }
      for (const [id, chunk] of this.chunks) {
        if (chunk.documentPath === update.documentPath) {
          this.chunks.set(id, { ...chunk, lastModified: update.lastModified });
        }
      }
    }
  }

  async resetIndex(embeddingDimensions: number): Promise<void> {
    this.resetDimensions.push(embeddingDimensions);
    this.meta = null;
    this.documents.clear();
    this.chunks.clear();
    this.ignored = [];
  }

  async searchHybrid(query: HybridQuery): Promise<readonly HybridSearchRow[]> {
    const chunks = [...this.chunks.values()].filter((chunk) => {
      if (query.category !== undefined && chunk.category !== query.category) return false;
      if (query.documentPath !== undefined && chunk.documentPath !== query.documentPath) return false;
      if (query.sourceType !== undefined && chunk.sourceType !== query.sourceType) return false;
      if (query.embeddingModel !== undefined && chunk.embeddingModel !== query.embeddingModel) return false;
      return true;
    });
    const queryTerms = new Set(tokenize(query.query));
    const lexical = chunks
      .map((chunk) => ({
        chunk,
        score: tokenize(`${chunk.documentTitle} ${chunk.titlePath.join(' ')} ${chunk.content}`)
          .filter((term) => queryTerms.has(term)).length,
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
      .slice(0, query.candidateLimit);
    const semantic = chunks
      .map((chunk) => ({ chunk, similarity: cosine(query.queryVector, chunk.embedding) }))
      .sort((a, b) => b.similarity - a.similarity || a.chunk.id.localeCompare(b.chunk.id))
      .slice(0, query.candidateLimit);

    const lexicalRank = new Map(lexical.map((entry, index) => [entry.chunk.id, index + 1]));
    const semanticRank = new Map(semantic.map((entry, index) => [entry.chunk.id, index + 1]));
    const similarityById = new Map(semantic.map((entry) => [entry.chunk.id, entry.similarity]));
    const ids = new Set([...lexicalRank.keys(), ...semanticRank.keys()]);

    return [...ids].map((id) => {
      const chunk = chunks.find((candidate) => candidate.id === id);
      if (chunk === undefined) {
        throw new Error(`Missing chunk ${id}`);
      }
      const similarity = similarityById.get(id);
      return {
        id: chunk.id,
        content: chunk.content,
        documentPath: chunk.documentPath,
        documentTitle: chunk.documentTitle,
        sectionTitle: chunk.sectionTitle,
        titlePath: [...chunk.titlePath],
        chunkIndex: chunk.chunkIndex,
        contentHash: chunk.contentHash,
        lastModified: chunk.lastModified,
        category: chunk.category,
        sourceType: chunk.sourceType,
        embeddingModel: chunk.embeddingModel,
        lexicalRank: lexicalRank.get(id) ?? null,
        lexicalScore: lexicalRank.has(id) ? 0.8 : null,
        vectorRank: semanticRank.get(id) ?? null,
        cosineDistance: similarity === undefined ? null : 1 - similarity,
      };
    });
  }
}

export class StubEmbeddingProvider implements EmbeddingProvider {
  constructor(readonly spec = DETERMINISTIC_MODEL_SPEC) {}

  async embedPassages(texts: readonly string[]): Promise<number[][]> {
    return texts.map((text) => this.vectorFor(text));
  }

  async embedQuery(query: string): Promise<number[]> {
    return this.vectorFor(query);
  }

  private vectorFor(text: string): number[] {
    const vector = new Array<number>(this.spec.dimensions).fill(0);
    for (const token of tokenize(text)) {
      let hash = 0;
      for (const char of token) {
        hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
      }
      vector[hash % this.spec.dimensions] = (vector[hash % this.spec.dimensions] ?? 0) + 1;
    }
    return vector;
  }
}
