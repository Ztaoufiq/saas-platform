import { MarkdownParser } from '../src/infrastructure/parsing/markdown-parser.js';
import {
  approximateTokens,
  SemanticChunker,
} from '../src/infrastructure/chunking/semantic-chunker.js';
import { hashContent } from '../src/domain/knowledge-chunk.js';

describe('SemanticChunker', () => {
  const parser = new MarkdownParser();

  const metadata = (contentHash: string) => ({
    contentHash,
    lastModified: '2026-12-30T00:00:00.000Z',
    category: 'documentation' as const,
    sourceType: 'documentation' as const,
    embeddingModel: 'BAAI/bge-m3',
    embeddingDimensions: 1024,
  });

  it('produces deterministic ids, provenance and bounded token chunks', () => {
    const content = [
      '# Guide',
      '## Part A',
      Array.from({ length: 20 }, (_, index) => `Sentence ${index} about tenant isolation.`).join('\n\n'),
      '## Part B',
      Array.from({ length: 20 }, (_, index) => `Sentence ${index} about outbox delivery.`).join('\n\n'),
    ].join('\n');
    const path = '.opencode/docs/guide.md';
    const parsed = parser.parse(path, content);
    const chunker = new SemanticChunker({ maxTokens: 120, overlapTokens: 25 });
    const drafts = chunker.chunk(parsed, metadata(hashContent(content)));

    expect(drafts.length).toBeGreaterThan(2);
    expect(drafts.map((draft) => draft.chunkIndex)).toEqual(
      drafts.map((_, index) => index),
    );
    expect(new Set(drafts.map((draft) => draft.id)).size).toBe(drafts.length);
    for (const draft of drafts) {
      expect(approximateTokens(draft.content)).toBeLessThanOrEqual(180);
      expect(draft.contentHash).toBe(hashContent(content));
      expect(draft.documentPath).toBe(path);
      expect(draft.documentTitle).toBe('Guide');
      expect(draft.embeddingModel).toBe('BAAI/bge-m3');
      expect(draft.embeddingDimensions).toBe(1024);
      expect(draft.titlePath.length).toBeGreaterThan(0);
    }
    expect(drafts[1]?.content).not.toBe(drafts[0]?.content);
  });

  it('never splits a code block or a table', () => {
    const code = '```ts\n' + Array.from({ length: 30 }, (_, i) => `const line${i} = ${i};`).join('\n') + '\n```';
    const table = '| a | b |\n| --- | --- |\n' + Array.from({ length: 20 }, (_, i) => `| row${i} | value${i} |`).join('\n');
    const content = `# Reference\n\n${code}\n\n${table}\n`;
    const parsed = parser.parse('.opencode/docs/reference.md', content);
    const drafts = new SemanticChunker({ maxTokens: 100, overlapTokens: 20 }).chunk(
      parsed,
      metadata(hashContent(content)),
    );
    expect(drafts.some((draft) => draft.content.includes(code))).toBe(true);
    expect(drafts.some((draft) => draft.content.includes(table))).toBe(true);
  });

  it('limits overlap to whole trailing blocks', () => {
    const paragraphs = Array.from({ length: 6 }, (_, i) => `Paragraph number ${i} with enough text to matter.`);
    const content = `# Context\n\n${paragraphs.join('\n\n')}\n`;
    const parsed = parser.parse('.opencode/docs/context.md', content);
    const drafts = new SemanticChunker({ maxTokens: 60, overlapTokens: 25 }).chunk(
      parsed,
      metadata(hashContent(content)),
    );
    expect(drafts.length).toBeGreaterThan(1);
    const first = drafts[0]?.content ?? '';
    const second = drafts[1]?.content ?? '';
    const firstParagraphs = paragraphs.filter((paragraph) => first.includes(paragraph));
    expect(firstParagraphs.length).toBeGreaterThan(0);
    expect(second).toContain(firstParagraphs[firstParagraphs.length - 1] ?? '');
  });
});
