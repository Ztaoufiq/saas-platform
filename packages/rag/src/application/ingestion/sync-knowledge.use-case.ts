import type { DocumentDiscovery } from '../ports/document-discovery.js';
import type { DocumentParser } from '../ports/document-parser.js';
import type { DocumentReader } from '../ports/document-reader.js';
import type { EmbeddingProvider } from '../ports/embedding-provider.js';
import type {
  DocumentLastModifiedUpdate,
  KnowledgeRepository,
} from '../ports/knowledge-repository.js';
import type { SecretScanner } from '../ports/secret-scanner.js';
import type { SemanticChunker } from '../ports/semantic-chunker.js';
import { evaluateDocumentPolicy } from '../../domain/document-policy.js';
import { EmbeddingProviderError } from '../../domain/errors.js';
import {
  assertValidEmbeddingVector,
  hashContent,
  type DocumentWithChunks,
  type IgnoredDocument,
  type KnowledgeChunk,
} from '../../domain/knowledge-chunk.js';
import { assertIndexModelMatches } from '../../domain/model-governance.js';

export interface SyncDependencies {
  readonly discovery: DocumentDiscovery;
  readonly reader: DocumentReader;
  readonly parser: DocumentParser;
  readonly chunker: SemanticChunker;
  readonly secretScanner: SecretScanner;
  readonly embeddingProvider: EmbeddingProvider;
  readonly repository: KnowledgeRepository;
  readonly embeddingBatchSize?: number;
}

export interface SyncResult {
  readonly indexedDocuments: number;
  readonly indexedChunks: number;
  readonly unchangedDocuments: number;
  readonly removedDocuments: number;
  readonly ignoredDocuments: readonly IgnoredDocument[];
  readonly secretDocuments: readonly string[];
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
}

interface PreparedDocument {
  readonly path: string;
  readonly contentHash: string;
  readonly lastModified: string;
  readonly drafts: ReturnType<SemanticChunker['chunk']>;
}

export class SyncKnowledgeUseCase {
  constructor(private readonly deps: SyncDependencies) {}

  async execute(): Promise<SyncResult> {
    const spec = this.deps.embeddingProvider.spec;
    await this.deps.repository.initialize();
    const meta = await this.deps.repository.getMeta();
    assertIndexModelMatches(spec, meta, { allowUninitialized: true });

    const files = await this.deps.discovery.discover();
    const existingStates = await this.deps.repository.getDocumentStates();
    const stateByPath = new Map(
      existingStates.map((state) => [state.documentPath, state]),
    );
    const discoveredPaths = new Set<string>();
    const ignored: IgnoredDocument[] = [];
    const prepared: PreparedDocument[] = [];
    const lastModifiedUpdates: DocumentLastModifiedUpdate[] = [];
    let unchangedDocuments = 0;

    for (const file of files) {
      const decision = evaluateDocumentPolicy(file.path);
      if (!decision.allowed || decision.category === undefined) {
        ignored.push({ path: file.path, reason: 'policy-excluded' });
        continue;
      }
      discoveredPaths.add(file.path);

      const content = await this.deps.reader.read(file.path);
      const secretFindings = this.deps.secretScanner.scan(file.path, content);
      if (secretFindings.length > 0) {
        const first = secretFindings[0];
        ignored.push({
          path: file.path,
          reason: 'secret-detected',
          ...(first?.line === undefined ? {} : { line: first.line }),
          ...(first?.rule === undefined ? {} : { rule: first.rule }),
        });
        continue;
      }

      const contentHash = hashContent(content);
      const existingState = stateByPath.get(file.path);
      if (existingState?.contentHash === contentHash) {
        unchangedDocuments += 1;
        if (existingState.lastModified !== file.lastModified) {
          lastModifiedUpdates.push({
            documentPath: file.path,
            lastModified: file.lastModified,
          });
        }
        continue;
      }

      const parsed = this.deps.parser.parse(file.path, content);
      const drafts = this.deps.chunker.chunk(parsed, {
        contentHash,
        lastModified: file.lastModified,
        category: decision.category,
        sourceType: decision.sourceType ?? decision.category,
        embeddingModel: spec.model,
        embeddingDimensions: spec.dimensions,
      });
      prepared.push({
        path: file.path,
        contentHash,
        lastModified: file.lastModified,
        drafts,
      });
    }

    const ignoredPaths = new Set(ignored.map((entry) => entry.path));
    const removedPaths = existingStates
      .map((state) => state.documentPath)
      .filter((path) => !discoveredPaths.has(path) || ignoredPaths.has(path));

    const allTexts = prepared.flatMap((doc) => doc.drafts.map((draft) => draft.content));
    const vectors = await this.embedInBatches(allTexts);

    const upserts: DocumentWithChunks[] = [];
    let vectorOffset = 0;
    let indexedChunks = 0;

    for (const document of prepared) {
      const firstDraft = document.drafts[0];
      if (firstDraft === undefined) {
        continue;
      }
      const chunks: KnowledgeChunk[] = document.drafts.map((draft) => {
        const embedding = vectors[vectorOffset];
        vectorOffset += 1;
        if (embedding === undefined) {
          throw new EmbeddingProviderError(
            `Missing embedding for chunk ${draft.id} of "${document.path}".`,
          );
        }
        return { ...draft, embedding };
      });
      indexedChunks += chunks.length;
      upserts.push({
        documentPath: document.path,
        contentHash: document.contentHash,
        documentTitle: firstDraft.documentTitle,
        category: firstDraft.category,
        sourceType: firstDraft.sourceType,
        lastModified: document.lastModified,
        chunks,
      });
    }

    await this.deps.repository.applySync({
      removedPaths,
      upserts,
      ignored,
      lastModifiedUpdates,
      meta: {
        embeddingProvider: spec.provider,
        embeddingModel: spec.model,
        embeddingDimensions: spec.dimensions,
      },
    });

    return {
      indexedDocuments: upserts.length,
      indexedChunks,
      unchangedDocuments,
      removedDocuments: removedPaths.length,
      ignoredDocuments: ignored,
      secretDocuments: ignored
        .filter((entry) => entry.reason === 'secret-detected')
        .map((entry) => entry.path),
      embeddingModel: spec.model,
      embeddingDimensions: spec.dimensions,
    };
  }

  private async embedInBatches(texts: readonly string[]): Promise<number[][]> {
    const batchSize = this.deps.embeddingBatchSize ?? 16;
    const vectors: number[][] = [];
    for (let index = 0; index < texts.length; index += batchSize) {
      const batch = texts.slice(index, index + batchSize);
      const embeddings = await this.deps.embeddingProvider.embedPassages(batch);
      if (embeddings.length !== batch.length) {
        throw new EmbeddingProviderError(
          `Embedding provider returned ${embeddings.length} vectors for ${batch.length} passages.`,
        );
      }
      for (const vector of embeddings) {
        assertValidEmbeddingVector(vector, this.deps.embeddingProvider.spec.dimensions);
      }
      vectors.push(...embeddings);
    }
    return vectors;
  }
}
