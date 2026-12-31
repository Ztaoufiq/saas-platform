import type {
  ChunkMetadata,
  SemanticChunker as SemanticChunkerPort,
} from '../../application/ports/semantic-chunker.js';
import {
  createChunkId,
  type ChunkDraft,
  type ParsedDocument,
} from '../../domain/knowledge-chunk.js';

export interface ChunkerOptions {
  readonly maxTokens: number;
  readonly overlapTokens: number;
}

export function approximateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function trailingBlocksWithinBudget(
  blocks: readonly string[],
  budgetTokens: number,
): string[] {
  if (budgetTokens <= 0) {
    return [];
  }
  const selected: string[] = [];
  let used = 0;
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    if (block === undefined) {
      continue;
    }
    const tokens = approximateTokens(block);
    if (used + tokens > budgetTokens) {
      break;
    }
    selected.unshift(block);
    used += tokens;
  }
  return selected;
}

export class SemanticChunker implements SemanticChunkerPort {
  constructor(private readonly options: ChunkerOptions) {}

  chunk(document: ParsedDocument, metadata: ChunkMetadata): readonly ChunkDraft[] {
    const drafts: ChunkDraft[] = [];
    let chunkIndex = 0;
    let carryOver: string[] = [];

    for (const section of document.sections) {
      const headingBlock = section.blocks.find((block) => block.kind === 'heading');
      const headingPrefix = headingBlock !== undefined
        ? `${headingBlock.text}\n\n`
        : '';
      const bodyBlocks = section.blocks.filter((block) => block.kind !== 'heading');

      let currentBlocks: string[] = [];
      let currentTokens = 0;

      const flush = (): void => {
        if (currentBlocks.length === 0) {
          return;
        }
        const overlapPrefix = carryOver.length > 0
          ? `${carryOver.join('\n\n')}\n\n`
          : '';
        const content = `${headingPrefix}${overlapPrefix}${currentBlocks.join('\n\n')}`.trim();
        drafts.push({
          id: createChunkId(document.path, chunkIndex, content),
          content,
          documentPath: document.path,
          documentTitle: document.title,
          sectionTitle: section.title,
          titlePath: [...section.titlePath],
          chunkIndex,
          contentHash: metadata.contentHash,
          sourceType: metadata.sourceType,
          lastModified: metadata.lastModified,
          category: metadata.category,
          embeddingModel: metadata.embeddingModel,
          embeddingDimensions: metadata.embeddingDimensions,
        });
        chunkIndex += 1;
        carryOver = trailingBlocksWithinBudget(
          currentBlocks,
          this.options.overlapTokens,
        );
        currentBlocks = [];
        currentTokens = 0;
      };

      for (const block of bodyBlocks) {
        const tokens = approximateTokens(block.text);
        if (currentBlocks.length > 0 && currentTokens + tokens > this.options.maxTokens) {
          flush();
        }
        currentBlocks.push(block.text);
        currentTokens += tokens;
      }
      flush();
      carryOver = [];
    }

    return drafts;
  }
}
