export class RagError extends Error {
  constructor(
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class EmbeddingModelMismatchError extends RagError {}

export class IndexNotInitializedError extends RagError {}

export class EmbeddingProviderError extends RagError {}

export class EmbeddingVectorError extends RagError {}

export class RagConfigurationError extends RagError {}

export class DocumentPolicyError extends RagError {}

export class InvalidQueryError extends RagError {}
