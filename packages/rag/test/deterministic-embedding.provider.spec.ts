import { DeterministicEmbeddingProvider } from '../src/infrastructure/embeddings/deterministic-embedding.provider.js';

describe('DeterministicEmbeddingProvider (test only)', () => {
  const provider = new DeterministicEmbeddingProvider();

  it('produces reproducible normalized vectors of the declared dimensions', async () => {
    const [a, b] = await provider.embedPassages(['tenant isolation', 'tenant isolation']);
    expect(a).toHaveLength(768);
    expect(a).toEqual(b);
    const norm = Math.sqrt((a ?? []).reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeCloseTo(1, 6);
  });

  it('gives higher cosine similarity to related text than to unrelated text', async () => {
    const [query, related, unrelated] = await provider.embedPassages([
      'tenant isolation tenantId',
      'tenant isolation with tenantId filtering',
      'saffron risotto recipe',
    ]);
    const dot = (x: number[] | undefined, y: number[] | undefined): number =>
      (x ?? []).reduce((sum, value, index) => sum + value * (y?.[index] ?? 0), 0);
    expect(dot(query, related)).toBeGreaterThan(dot(query, unrelated));
  });
});
