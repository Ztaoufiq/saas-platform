import type { EmbeddingProvider } from '../../application/ports/embedding-provider.js';
import {
  EmbeddingProviderError,
  type EmbeddingVectorError,
} from '../../domain/errors.js';
import { assertValidEmbeddingVector } from '../../domain/knowledge-chunk.js';
import type { EmbeddingModelSpec } from '../../domain/model-governance.js';

export interface OllamaEmbeddingOptions {
  readonly ollamaUrl: string;
  readonly timeoutMs: number;
  readonly fetchImpl?: typeof fetch;
}

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly spec: EmbeddingModelSpec;

  private readonly fetchImpl: typeof fetch;

  constructor(
    spec: EmbeddingModelSpec,
    private readonly options: OllamaEmbeddingOptions,
  ) {
    this.spec = spec;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async embedPassages(texts: readonly string[]): Promise<number[][]> {
    return this.request(texts.map((text) => `${this.spec.passagePrefix}${text}`));
  }

  async embedQuery(query: string): Promise<number[]> {
    const vectors = await this.request([`${this.spec.queryPrefix}${query}`]);
    const vector = vectors[0];
    if (vector === undefined) {
      throw new EmbeddingProviderError('Ollama returned no embedding for the query.');
    }
    return vector;
  }

  private async request(inputs: readonly string[]): Promise<number[][]> {
    if (inputs.length === 0) {
      return [];
    }

    const url = `${this.options.ollamaUrl.replace(/\/+$/, '')}/api/embed`;
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await this.fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model: this.spec.model, input: [...inputs] }),
          signal: AbortSignal.timeout(this.options.timeoutMs),
        });
        if (!response.ok) {
          if (response.status >= 500 && attempt === 0) {
            lastError = new Error(`HTTP ${response.status}`);
            continue;
          }
          throw new EmbeddingProviderError(
            `Ollama embedding request failed with HTTP ${response.status} for model "${this.spec.model}".`,
          );
        }
        return this.parseResponse(await response.json(), inputs.length);
      } catch (error) {
        if (error instanceof EmbeddingProviderError || this.isVectorError(error)) {
          throw error;
        }
        lastError = error;
      }
    }

    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new EmbeddingProviderError(
      `Ollama embedding request failed at ${url}: ${detail}`,
      { cause: lastError },
    );
  }

  private parseResponse(payload: unknown, expectedCount: number): number[][] {
    if (typeof payload !== 'object' || payload === null) {
      throw new EmbeddingProviderError('Ollama returned a non-object payload.');
    }
    const embeddings = (payload as { embeddings?: unknown }).embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== expectedCount) {
      throw new EmbeddingProviderError(
        `Ollama returned ${Array.isArray(embeddings) ? embeddings.length : 0} embeddings, expected ${expectedCount}.`,
      );
    }

    const vectors: number[][] = [];
    for (const candidate of embeddings) {
      if (
        !Array.isArray(candidate) ||
        candidate.some((value) => typeof value !== 'number')
      ) {
        throw new EmbeddingProviderError('Ollama returned a malformed embedding vector.');
      }
      const vector = candidate as number[];
      assertValidEmbeddingVector(vector, this.spec.dimensions);
      vectors.push(vector);
    }
    return vectors;
  }

  private isVectorError(error: unknown): error is EmbeddingVectorError {
    return error instanceof Error && error.name === 'EmbeddingVectorError';
  }
}
