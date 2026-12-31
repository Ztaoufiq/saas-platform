import { createHash } from 'node:crypto';
import type { EmbeddingProvider } from '../../application/ports/embedding-provider.js';
import { assertValidEmbeddingVector } from '../../domain/knowledge-chunk.js';
import type { EmbeddingModelSpec } from '../../domain/model-governance.js';
import { tokenize } from '../../domain/relevance.js';

export const DETERMINISTIC_MODEL_SPEC: EmbeddingModelSpec = {
  provider: 'deterministic',
  model: 'deterministic-hash-v1',
  dimensions: 768,
  queryPrefix: '',
  passagePrefix: '',
};

function l2Normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    return vector;
  }
  return vector.map((value) => value / norm);
}

/**
 * Test-only provider: reproducible hashed bag-of-words vectors.
 * It validates the ingestion, storage and hybrid retrieval pipeline without Ollama.
 * It does not provide semantic generalization; calibrate thresholds with bge-m3.
 */
export class DeterministicEmbeddingProvider implements EmbeddingProvider {
  readonly spec: EmbeddingModelSpec;

  constructor(spec: EmbeddingModelSpec = DETERMINISTIC_MODEL_SPEC) {
    this.spec = spec;
  }

  async embedPassages(texts: readonly string[]): Promise<number[][]> {
    return texts.map((text) => this.embed(`${this.spec.passagePrefix}${text}`));
  }

  async embedQuery(query: string): Promise<number[]> {
    return this.embed(`${this.spec.queryPrefix}${query}`);
  }

  private embed(text: string): number[] {
    const vector = new Array<number>(this.spec.dimensions).fill(0);
    const frequencies = new Map<string, number>();
    for (const token of tokenize(text)) {
      frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
    }

    for (const [token, count] of frequencies) {
      const digest = createHash('sha256').update(token, 'utf8').digest();
      const bucket = digest.readUInt32BE(0) % this.spec.dimensions;
      const sign = (digest[4] ?? 0) % 2 === 0 ? 1 : -1;
      vector[bucket] = (vector[bucket] ?? 0) + sign * (1 + Math.log(count));
    }

    const normalized = l2Normalize(vector);
    assertValidEmbeddingVector(normalized, this.spec.dimensions);
    return normalized;
  }
}
