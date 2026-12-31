import type {
  DocumentLastModifiedUpdate,
  HybridQuery,
  KnowledgeRepository,
  KnowledgeStatus,
  SyncPlan,
} from '../../application/ports/knowledge-repository.js';
import { tokenize, type HybridSearchRow } from '../../domain/relevance.js';
import type {
  DocumentIndexState,
  IgnoredDocument,
  IndexMeta,
  KnowledgeChunk,
} from '../../domain/knowledge-chunk.js';
import {
  assertIndexModelMatches,
  type EmbeddingModelSpec,
} from '../../domain/model-governance.js';

export function cosineSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}

function matchesFilters(
  chunk: KnowledgeChunk,
  query: HybridQuery,
): boolean {
  if (query.category !== undefined && chunk.category !== query.category) {
    return false;
  }
  if (query.documentPath !== undefined && chunk.documentPath !== query.documentPath) {
    return false;
  }
  if (query.sourceType !== undefined && chunk.sourceType !== query.sourceType) {
    return false;
  }
  if (query.embeddingModel !== undefined && chunk.embeddingModel !== query.embeddingModel) {
    return false;
  }
  return true;
}

export class InMemoryKnowledgeRepository implements KnowledgeRepository {
  meta: IndexMeta | null = null;
  readonly documents = new Map<string, DocumentIndexState>();
  readonly chunks = new Map<string, KnowledgeChunk>();
  ignored: IgnoredDocument[] = [];
  appliedPlans: SyncPlan[] = [];
  resetDimensions: number[] = [];

  constructor(private readonly expectedSpec?: EmbeddingModelSpec) {}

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
    if (this.expectedSpec !== undefined) {
      assertIndexModelMatches(this.expectedSpec, this.meta);
    }
    if (!Number.isInteger(query.candidateLimit) || query.candidateLimit < 1) {
      throw new Error('Invalid candidateLimit.');
    }

    const chunks = [...this.chunks.values()].filter((chunk) =>
      matchesFilters(chunk, query),
    );
    const queryTerms = new Set(tokenize(query.query));
    const lexical = chunks
      .map((chunk) => {
        const contentTerms = new Set(
          tokenize(
            [
              chunk.documentTitle,
              chunk.sectionTitle ?? '',
              chunk.titlePath.join(' '),
              chunk.content,
            ].join(' '),
          ),
        );
        let score = 0;
        for (const term of queryTerms) {
          if (contentTerms.has(term)) {
            score += 1;
          }
        }
        return { chunk, score };
      })
      .filter((entry) => queryTerms.size > 0 && entry.score === queryTerms.size)
      .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
      .slice(0, query.candidateLimit);
    const semantic = chunks
      .map((chunk) => ({
        chunk,
        similarity: cosineSimilarity(query.queryVector, chunk.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity || a.chunk.id.localeCompare(b.chunk.id))
      .slice(0, query.candidateLimit);

    const lexicalRank = new Map(lexical.map((entry, index) => [entry.chunk.id, index + 1]));
    const lexicalScore = new Map(lexical.map((entry) => [entry.chunk.id, entry.score]));
    const vectorRank = new Map(semantic.map((entry, index) => [entry.chunk.id, index + 1]));
    const cosineDistance = new Map(
      semantic.map((entry) => [entry.chunk.id, 1 - entry.similarity]),
    );
    const ids = new Set([...lexicalRank.keys(), ...vectorRank.keys()]);

    return [...ids].map((id) => {
      const chunk = chunks.find((candidate) => candidate.id === id);
      if (chunk === undefined) {
        throw new Error(`Missing chunk ${id}`);
      }
      const distance = cosineDistance.get(id);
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
        lexicalScore: lexicalScore.get(id) ?? null,
        vectorRank: vectorRank.get(id) ?? null,
        cosineDistance: distance === undefined ? null : distance,
      };
    });
  }

  async close(): Promise<void> {}
}
