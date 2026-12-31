import type { EmbeddingModelSpec } from '../../domain/model-governance.js';

export interface EmbeddingProvider {
  readonly spec: EmbeddingModelSpec;
  embedPassages(texts: readonly string[]): Promise<number[][]>;
  embedQuery(query: string): Promise<number[]>;
}

export const EMBEDDING_PROVIDER = Symbol('RAG_EMBEDDING_PROVIDER');
