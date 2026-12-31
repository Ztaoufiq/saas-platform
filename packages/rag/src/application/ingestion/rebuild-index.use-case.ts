import { assertEmbeddingDimensions } from '../../domain/model-governance.js';
import type { EmbeddingProvider } from '../ports/embedding-provider.js';
import type { KnowledgeRepository } from '../ports/knowledge-repository.js';
import { SyncKnowledgeUseCase, type SyncResult } from './sync-knowledge.use-case.js';

export interface RebuildDependencies {
  readonly repository: KnowledgeRepository;
  readonly embeddingProvider: EmbeddingProvider;
  readonly sync: SyncKnowledgeUseCase;
}

export class RebuildIndexUseCase {
  constructor(private readonly deps: RebuildDependencies) {}

  async execute(): Promise<SyncResult> {
    const spec = this.deps.embeddingProvider.spec;
    assertEmbeddingDimensions(spec.dimensions);
    await this.deps.repository.initialize();
    await this.deps.repository.resetIndex(spec.dimensions);
    return this.deps.sync.execute();
  }
}
