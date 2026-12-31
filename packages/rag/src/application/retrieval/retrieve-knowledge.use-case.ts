import { InvalidQueryError } from '../../domain/errors.js';
import { assertIndexModelMatches } from '../../domain/model-governance.js';
import { fuseAndFilter, type RelevanceThresholds, type SearchHit } from '../../domain/relevance.js';
import type { EmbeddingProvider } from '../ports/embedding-provider.js';
import type { KnowledgeRepository } from '../ports/knowledge-repository.js';

export interface RetrieveOptions {
  readonly category?: string;
  readonly documentPath?: string;
  readonly sourceType?: string;
  readonly embeddingModel?: string;
  readonly topK?: number;
  readonly thresholds?: RelevanceThresholds;
}

export interface RetrieveDependencies {
  readonly embeddingProvider: EmbeddingProvider;
  readonly repository: KnowledgeRepository;
  readonly thresholds: RelevanceThresholds;
}

export class RetrieveKnowledgeUseCase {
  constructor(private readonly deps: RetrieveDependencies) {}

  async execute(query: string, options: RetrieveOptions = {}): Promise<readonly SearchHit[]> {
    const trimmed = query.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      throw new InvalidQueryError('RAG query must contain between 1 and 1000 characters.');
    }

    const spec = this.deps.embeddingProvider.spec;
    const meta = await this.deps.repository.getMeta();
    assertIndexModelMatches(spec, meta);

    const thresholds: RelevanceThresholds = {
      ...this.deps.thresholds,
      ...(options.thresholds ?? {}),
      topK: options.topK ?? this.deps.thresholds.topK,
    };
    const queryVector = await this.deps.embeddingProvider.embedQuery(trimmed);
    const rows = await this.deps.repository.searchHybrid({
      query: trimmed,
      queryVector,
      category: options.category,
      documentPath: options.documentPath,
      sourceType: options.sourceType,
      embeddingModel: options.embeddingModel,
      candidateLimit: Math.max(thresholds.topK * 4, 20),
    });

    return fuseAndFilter(rows, trimmed, thresholds);
  }
}
