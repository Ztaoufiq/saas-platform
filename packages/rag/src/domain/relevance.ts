export type MatchedMode = 'hybrid' | 'lexical' | 'semantic';

export interface RelevanceThresholds {
  readonly topK: number;
  readonly rrfK: number;
  readonly minRrfScore: number;
  readonly minCosineSimilarity: number;
  readonly minLexicalCoverage: number;
  readonly minMargin: number;
}

export interface HybridSearchRow {
  readonly id: string;
  readonly content: string;
  readonly documentPath: string;
  readonly documentTitle: string;
  readonly sectionTitle: string | null;
  readonly titlePath: readonly string[];
  readonly chunkIndex: number;
  readonly contentHash: string;
  readonly lastModified: string;
  readonly category: string;
  readonly sourceType: string;
  readonly embeddingModel: string;
  readonly lexicalRank: number | null;
  readonly lexicalScore: number | null;
  readonly vectorRank: number | null;
  readonly cosineDistance: number | null;
}

export interface SearchHit {
  readonly id: string;
  readonly content: string;
  readonly documentPath: string;
  readonly documentTitle: string;
  readonly sectionTitle: string | null;
  readonly titlePath: readonly string[];
  readonly chunkIndex: number;
  readonly contentHash: string;
  readonly lastModified: string;
  readonly category: string;
  readonly sourceType: string;
  readonly embeddingModel: string;
  readonly score: number;
  readonly rrfScore: number;
  readonly lexicalRank: number | null;
  readonly lexicalScore: number | null;
  readonly vectorRank: number | null;
  readonly cosineSimilarity: number;
  readonly lexicalCoverage: number;
  readonly matchedMode: MatchedMode;
}

export function rrfScore(rank: number | null, k: number): number {
  return rank === null ? 0 : 1 / (k + rank);
}

export function cosineSimilarityFromDistance(distance: number): number {
  return 1 - distance;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .match(/[\p{L}\p{N}_-]+/gu)
    ?? [];
}

export function computeLexicalCoverage(query: string, content: string): number {
  const queryTerms = new Set(tokenize(query));
  if (queryTerms.size === 0) {
    return 0;
  }
  const contentTerms = new Set(tokenize(content));
  let matched = 0;
  for (const term of queryTerms) {
    if (contentTerms.has(term)) {
      matched += 1;
    }
  }
  return matched / queryTerms.size;
}

export function fuseAndFilter(
  rows: readonly HybridSearchRow[],
  query: string,
  thresholds: RelevanceThresholds,
): SearchHit[] {
  const hits: SearchHit[] = [];

  for (const row of rows) {
    if (
      row.lexicalRank === null &&
      row.vectorRank === null
    ) {
      continue;
    }

    const fused = rrfScore(row.lexicalRank, thresholds.rrfK)
      + rrfScore(row.vectorRank, thresholds.rrfK);
    const cosineSimilarity = row.cosineDistance === null
      ? 0
      : cosineSimilarityFromDistance(row.cosineDistance);
    const lexicalCoverage = computeLexicalCoverage(
      query,
      [
        row.documentTitle,
        row.sectionTitle ?? '',
        row.titlePath.join(' '),
        row.content,
      ].join(' '),
    );

    if (
      fused < thresholds.minRrfScore ||
      cosineSimilarity < thresholds.minCosineSimilarity ||
      lexicalCoverage < thresholds.minLexicalCoverage
    ) {
      continue;
    }

    const matchedMode: MatchedMode =
      row.lexicalRank !== null && row.vectorRank !== null
        ? 'hybrid'
        : row.lexicalRank !== null
          ? 'lexical'
          : 'semantic';

    hits.push({
      id: row.id,
      content: row.content,
      documentPath: row.documentPath,
      documentTitle: row.documentTitle,
      sectionTitle: row.sectionTitle,
      titlePath: [...row.titlePath],
      chunkIndex: row.chunkIndex,
      contentHash: row.contentHash,
      lastModified: row.lastModified,
      category: row.category,
      sourceType: row.sourceType,
      embeddingModel: row.embeddingModel,
      score: fused,
      rrfScore: fused,
      lexicalRank: row.lexicalRank,
      lexicalScore: row.lexicalScore,
      vectorRank: row.vectorRank,
      cosineSimilarity,
      lexicalCoverage,
      matchedMode,
    });
  }

  hits.sort((a, b) =>
    b.rrfScore - a.rrfScore ||
    b.cosineSimilarity - a.cosineSimilarity ||
    a.id.localeCompare(b.id));

  if (hits.length === 0) {
    return [];
  }

  const best = hits[0];
  if (best === undefined) {
    return [];
  }
  if (best.rrfScore < thresholds.minRrfScore + thresholds.minMargin) {
    return [];
  }

  return hits.slice(0, thresholds.topK);
}
