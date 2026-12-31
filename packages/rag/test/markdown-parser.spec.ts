import { MarkdownParser } from '../src/infrastructure/parsing/markdown-parser.js';

describe('MarkdownParser', () => {
  const parser = new MarkdownParser();

  it('respects ATX headings and builds titlePath', () => {
    const content = [
      '# Architecture',
      'Intro text.',
      '## Domain Layer',
      'Domain rules.',
      '### Aggregates',
      'Aggregate details.',
      '## Application Layer',
      'Use cases.',
    ].join('\n');
    const parsed = parser.parse('.opencode/docs/architecture.md', content);
    expect(parsed.title).toBe('Architecture');
    expect(parsed.sections.map((section) => section.title)).toEqual([
      'Architecture',
      'Domain Layer',
      'Aggregates',
      'Application Layer',
    ]);
    expect(parsed.sections[2]?.titlePath).toEqual([
      'Architecture',
      'Domain Layer',
      'Aggregates',
    ]);
    expect(parsed.sections[3]?.titlePath).toEqual(['Architecture', 'Application Layer']);
  });

  it('keeps fenced code blocks intact and ignores headings inside them', () => {
    const content = [
      '# Guide',
      '```bash',
      '# Not a heading',
      'npm run rag:sync',
      '```',
      'After code.',
    ].join('\n');
    const parsed = parser.parse('.opencode/docs/guide.md', content);
    expect(parsed.sections).toHaveLength(1);
    const blocks = parsed.sections[0]?.blocks ?? [];
    expect(blocks.find((block) => block.kind === 'code')?.text).toContain(
      '# Not a heading\nnpm run rag:sync',
    );
  });

  it('groups tables and lists as distinct atomic blocks', () => {
    const content = [
      '# Rules',
      '| Column | Value |',
      '| --- | --- |',
      '| a | b |',
      '- first item',
      '- second item',
      '  - nested item',
      'End paragraph.',
    ].join('\n');
    const parsed = parser.parse('.opencode/rules/rules.md', content);
    const blocks = parsed.sections[0]?.blocks ?? [];
    expect(blocks.filter((block) => block.kind === 'table')).toHaveLength(1);
    expect(blocks.filter((block) => block.kind === 'list')).toHaveLength(1);
    expect(blocks.find((block) => block.kind === 'list')?.text).toContain('nested item');
    expect(blocks.find((block) => block.kind === 'paragraph')?.text).toBe('End paragraph.');
  });
});
