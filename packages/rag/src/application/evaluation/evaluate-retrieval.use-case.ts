import { hashContent } from '../../domain/knowledge-chunk.js';
import { assertIndexModelMatches } from '../../domain/model-governance.js';
import type { SearchHit } from '../../domain/relevance.js';
import type { DocumentDiscovery } from '../ports/document-discovery.js';
import type { DocumentReader } from '../ports/document-reader.js';
import type { EmbeddingProvider } from '../ports/embedding-provider.js';
import type { KnowledgeRepository } from '../ports/knowledge-repository.js';
import type { RetrieveKnowledgeUseCase } from '../retrieval/retrieve-knowledge.use-case.js';
import {
  EVALUATION_QUESTIONS,
  type EvaluationQuestion,
} from './evaluation-questions.js';

export interface QuestionMetric {
  readonly id: string;
  readonly query: string;
  readonly expectedDocumentPaths: readonly string[];
  readonly returnedDocuments: readonly string[];
  readonly recallAtK: number;
  readonly precisionAtK: number;
  readonly mrr: number;
  readonly provenanceValid: boolean;
  readonly passed: boolean;
}

export interface IndexIntegrity {
  readonly staleDocuments: readonly string[];
  readonly indexedDeletedPaths: readonly string[];
}

export interface EvalReport {
  readonly embeddingProvider: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
  readonly questionCount: number;
  readonly recallAtK: number;
  readonly precisionAtK: number;
  readonly mrr: number;
  readonly provenanceValidCount: number;
  readonly abstainedEmptyCount: number;
  readonly integrity: IndexIntegrity;
  readonly questions: readonly QuestionMetric[];
}

export interface EvaluateDependencies {
  readonly retrieve: RetrieveKnowledgeUseCase;
  readonly repository: KnowledgeRepository;
  readonly discovery: DocumentDiscovery;
  readonly reader: DocumentReader;
  readonly embeddingProvider: EmbeddingProvider;
  readonly questions?: readonly EvaluationQuestion[];
}

export function isProvenanceComplete(hit: SearchHit): boolean {
  return (
    hit.documentPath.length > 0 &&
    hit.documentTitle.length > 0 &&
    hit.chunkIndex >= 0 &&
    hit.contentHash.length === 64 &&
    hit.lastModified.length > 0 &&
    hit.category.length > 0 &&
    Number.isFinite(hit.score) &&
    Array.isArray(hit.titlePath) &&
    (hit.matchedMode === 'hybrid' ||
      hit.matchedMode === 'lexical' ||
      hit.matchedMode === 'semantic')
  );
}

function average(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export class EvaluateRetrievalUseCase {
  constructor(private readonly deps: EvaluateDependencies) {}

  async execute(options?: { readonly topK?: number }): Promise<EvalReport> {
    const spec = this.deps.embeddingProvider.spec;
    const meta = await this.deps.repository.getMeta();
    assertIndexModelMatches(spec, meta);

    const questions = this.deps.questions ?? EVALUATION_QUESTIONS;
    const retrieveOptions = options?.topK === undefined ? {} : { topK: options.topK };
    const metrics: QuestionMetric[] = [];

    for (const question of questions) {
      const hits = await this.deps.retrieve.execute(question.query, retrieveOptions);
      const expected = new Set(question.expectedDocumentPaths);
      const returnedDocuments = [...new Set(hits.map((hit) => hit.documentPath))];
      const relevantPaths = new Set(
        hits
          .filter((hit) => expected.has(hit.documentPath))
          .map((hit) => hit.documentPath),
      );
      const provenanceValid = hits.every(isProvenanceComplete);
      const abstained = hits.length === 0;

      const recallAtK = question.mustReturnEmpty === true
        ? (abstained ? 1 : 0)
        : expected.size === 0
          ? 0
          : relevantPaths.size / expected.size;
      const precisionAtK = hits.length === 0
        ? (question.mustReturnEmpty === true ? 1 : 0)
        : hits.filter((hit) => expected.has(hit.documentPath)).length / hits.length;
      const firstRelevantRank = hits.findIndex((hit) => expected.has(hit.documentPath)) + 1;
      const mrr = question.mustReturnEmpty === true
        ? (abstained ? 1 : 0)
        : firstRelevantRank > 0
          ? 1 / firstRelevantRank
          : 0;
      const passed = question.mustReturnEmpty === true
        ? abstained && provenanceValid
        : recallAtK > 0 && provenanceValid;

      metrics.push({
        id: question.id,
        query: question.query,
        expectedDocumentPaths: [...question.expectedDocumentPaths],
        returnedDocuments,
        recallAtK,
        precisionAtK,
        mrr,
        provenanceValid,
        passed,
      });
    }

    const integrity = await this.checkIntegrity();

    return {
      embeddingProvider: spec.provider,
      embeddingModel: spec.model,
      embeddingDimensions: spec.dimensions,
      questionCount: metrics.length,
      recallAtK: average(metrics.map((metric) => metric.recallAtK)),
      precisionAtK: average(metrics.map((metric) => metric.precisionAtK)),
      mrr: average(metrics.map((metric) => metric.mrr)),
      provenanceValidCount: metrics.filter((metric) => metric.provenanceValid).length,
      abstainedEmptyCount: metrics.filter((metric) => metric.returnedDocuments.length === 0)
        .length,
      integrity,
      questions: metrics,
    };
  }

  private async checkIntegrity(): Promise<IndexIntegrity> {
    const discovered = await this.deps.discovery.discover();
    const discoveredPaths = new Set(discovered.map((file) => file.path));
    const states = await this.deps.repository.getDocumentStates();
    const staleDocuments: string[] = [];
    const indexedDeletedPaths: string[] = [];

    for (const state of states) {
      if (!discoveredPaths.has(state.documentPath)) {
        indexedDeletedPaths.push(state.documentPath);
        continue;
      }
      try {
        const content = await this.deps.reader.read(state.documentPath);
        if (hashContent(content) !== state.contentHash) {
          staleDocuments.push(state.documentPath);
        }
      } catch {
        indexedDeletedPaths.push(state.documentPath);
      }
    }

    return { staleDocuments, indexedDeletedPaths };
  }
}
