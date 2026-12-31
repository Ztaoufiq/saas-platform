import { basename } from 'node:path';
import type { DocumentParser } from '../../application/ports/document-parser.js';
import type {
  ParsedBlock,
  ParsedDocument,
  ParsedSection,
} from '../../domain/knowledge-chunk.js';

interface HeadingEntry {
  readonly level: number;
  readonly title: string;
}

const HEADING_REGEX = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_REGEX = /^\s*(`{3,}|~{3,})/;
const TABLE_LINE_REGEX = /^\s*\|/;
const LIST_LINE_REGEX = /^\s*(?:[-*+]|\d+[.)])\s+/;
const INDENTED_REGEX = /^\s{2,}\S/;

export class MarkdownParser implements DocumentParser {
  parse(documentPath: string, content: string): ParsedDocument {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const fallbackTitle = basename(documentPath, '.md');
    const sections: ParsedSection[] = [];
    const headingStack: HeadingEntry[] = [];
    let documentTitle = fallbackTitle;
    let hasH1 = false;

    let currentTitle = fallbackTitle;
    let currentLevel = 1;
    let currentTitlePath: string[] = [fallbackTitle];
    let currentBlocks: ParsedBlock[] = [];
    let pendingKind: ParsedBlock['kind'] | 'none' = 'none';
    let pendingLines: string[] = [];

    let fenceChar: string | null = null;
    let fenceLength = 0;
    let fenceLines: string[] = [];

    const isPendingList = (): boolean => pendingKind === 'list';

    const flushPending = (): void => {
      if (pendingKind !== 'none' && pendingLines.length > 0) {
        currentBlocks.push({
          kind: pendingKind,
          text: pendingLines.join('\n').trim(),
        });
      }
      pendingKind = 'none';
      pendingLines = [];
    };

    const flushSection = (): void => {
      flushPending();
      if (currentBlocks.length > 0) {
        sections.push({
          level: currentLevel,
          title: currentTitle,
          titlePath: [...currentTitlePath],
          blocks: currentBlocks,
        });
      }
      currentBlocks = [];
    };

    const startSection = (level: number, title: string): void => {
      flushSection();
      while (headingStack.length > 0 && (headingStack.at(-1)?.level ?? 0) >= level) {
        headingStack.pop();
      }
      headingStack.push({ level, title });
      if (level === 1 && !hasH1) {
        documentTitle = title;
        hasH1 = true;
      }
      currentLevel = level;
      currentTitle = title;
      currentTitlePath = headingStack.map((entry) => entry.title);
      currentBlocks = [{ kind: 'heading', text: `${'#'.repeat(level)} ${title}` }];
    };

    const appendLines = (kind: ParsedBlock['kind'], line: string): void => {
      if (pendingKind !== kind) {
        flushPending();
        pendingKind = kind;
      }
      pendingLines.push(line);
    };

    for (const line of lines) {
      if (fenceChar !== null) {
        const closeMatch = /^\s*(`+|~+)\s*$/.exec(line);
        if (
          closeMatch !== null &&
          closeMatch[1]?.[0] === fenceChar &&
          (closeMatch[1]?.length ?? 0) >= fenceLength
        ) {
          fenceLines.push(line);
          currentBlocks.push({ kind: 'code', text: fenceLines.join('\n') });
          fenceChar = null;
          fenceLength = 0;
          fenceLines = [];
        } else {
          fenceLines.push(line);
        }
        continue;
      }

      const fenceMatch = FENCE_REGEX.exec(line);
      if (fenceMatch !== null && fenceMatch[1] !== undefined) {
        flushPending();
        fenceChar = fenceMatch[1][0] ?? null;
        fenceLength = fenceMatch[1].length;
        fenceLines = [line];
        continue;
      }

      const headingMatch = HEADING_REGEX.exec(line);
      if (headingMatch !== null && headingMatch[1] !== undefined && headingMatch[2] !== undefined) {
        startSection(headingMatch[1].length, headingMatch[2].trim());
        continue;
      }

      if (line.trim().length === 0) {
        flushPending();
        continue;
      }

      if (TABLE_LINE_REGEX.test(line)) {
        appendLines('table', line);
        continue;
      }

      if (LIST_LINE_REGEX.test(line) || (isPendingList() && INDENTED_REGEX.test(line))) {
        appendLines('list', line);
        continue;
      }

      appendLines('paragraph', line);
    }

    if (fenceChar !== null) {
      flushPending();
      currentBlocks.push({ kind: 'code', text: fenceLines.join('\n') });
    }

    flushSection();
    return { path: documentPath, title: documentTitle, sections };
  }
}
