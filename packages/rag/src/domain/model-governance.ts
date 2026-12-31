import {
  EmbeddingModelMismatchError,
  IndexNotInitializedError,
  RagConfigurationError,
} from './errors.js';
import type { IndexMeta } from './knowledge-chunk.js';

export interface EmbeddingModelSpec {
  readonly provider: string;
  readonly model: string;
  readonly dimensions: number;
  readonly queryPrefix: string;
  readonly passagePrefix: string;
}

export interface KnownEmbeddingModel {
  readonly dimensions: number;
  readonly queryPrefix: string;
  readonly passagePrefix: string;
}

export const KNOWN_EMBEDDING_MODELS: Readonly<
  Record<string, KnownEmbeddingModel>
> = {
  'BAAI/bge-m3': {
    dimensions: 1024,
    queryPrefix: '',
    passagePrefix: '',
  },
  'intfloat/multilingual-e5-base': {
    dimensions: 768,
    queryPrefix: 'query: ',
    passagePrefix: 'passage: ',
  },
  'deterministic-hash-v1': {
    dimensions: 768,
    queryPrefix: '',
    passagePrefix: '',
  },
};

export function assertEmbeddingDimensions(dimensions: number): void {
  if (!Number.isInteger(dimensions) || dimensions < 1 || dimensions > 4096) {
    throw new RagConfigurationError(
      `Invalid embedding dimensions ${dimensions}; expected an integer between 1 and 4096.`,
    );
  }
}

export function assertIndexModelMatches(
  expected: EmbeddingModelSpec,
  meta: IndexMeta | null,
  options?: { readonly allowUninitialized?: boolean },
): void {
  if (meta === null) {
    if (options?.allowUninitialized === true) {
      return;
    }
    throw new IndexNotInitializedError(
      'RAG index is not initialized. Run "npm run rag:sync" first.',
    );
  }

  if (
    meta.embeddingProvider !== expected.provider ||
    meta.embeddingModel !== expected.model ||
    meta.embeddingDimensions !== expected.dimensions
  ) {
    throw new EmbeddingModelMismatchError(
      `RAG index was built with provider="${meta.embeddingProvider}", ` +
        `model="${meta.embeddingModel}", dimensions=${meta.embeddingDimensions}, ` +
        `but current configuration is provider="${expected.provider}", ` +
        `model="${expected.model}", dimensions=${expected.dimensions}. ` +
        'Vector spaces are incompatible; run "npm run rag:rebuild" to rebuild the index.',
    );
  }
}
