import type { DocumentCategory } from './knowledge-chunk.js';

export interface PolicyDecision {
  readonly allowed: boolean;
  readonly reason?: string;
  readonly category?: DocumentCategory;
  readonly sourceType?: DocumentCategory;
}

interface AllowedPattern {
  readonly pattern: RegExp;
  readonly category: DocumentCategory;
}

export const ALLOWED_PATTERNS: readonly AllowedPattern[] = [
  {
    pattern: /^\.opencode\/docs\/[^/]+\.md$/,
    category: 'documentation',
  },
  {
    pattern: /^\.opencode\/rules\/[^/]+\.md$/,
    category: 'rule',
  },
  {
    pattern: /^\.opencode\/workflows\/[^/]+\.md$/,
    category: 'workflow',
  },
  {
    pattern: /^\.opencode\/tests\/scenarios\/[^/]+\.md$/,
    category: 'scenario',
  },
  {
    pattern: /^\.opencode\/skills\/[^/]+\/SKILL\.md$/,
    category: 'skill',
  },
  {
    pattern: /^\.opencode\/commands\/[^/]+\.md$/,
    category: 'command',
  },
];

export const DENIED_FILENAMES: ReadonlySet<string> = new Set([
  'tasks.md',
  'session-state.md',
  'context.md',
  'harness.md',
  'cheatsheet.md',
  'entretien.md',
  'github.md',
  '.env',
  '.env.example',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
]);

export const DENIED_SEGMENTS: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'build',
  '.local',
  'coverage',
  '.next',
  'agents',
  'contexts',
  'mcp',
  '.git',
]);

export function normalizeDocumentPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

export function evaluateDocumentPolicy(rawPath: string): PolicyDecision {
  const path = normalizeDocumentPath(rawPath);

  if (
    path.length === 0 ||
    path.startsWith('/') ||
    path.includes('\0') ||
    path.split('/').includes('..')
  ) {
    return { allowed: false, reason: 'invalid-path' };
  }

  if (!path.endsWith('.md')) {
    return { allowed: false, reason: 'not-markdown' };
  }

  const segments = path.split('/');
  const filename = segments[segments.length - 1] ?? '';
  if (DENIED_FILENAMES.has(filename.toLowerCase())) {
    return { allowed: false, reason: 'denied-filename' };
  }

  for (const segment of segments) {
    if (DENIED_SEGMENTS.has(segment)) {
      return { allowed: false, reason: 'denied-directory' };
    }
    if (segment.startsWith('.env')) {
      return { allowed: false, reason: 'env-file' };
    }
  }

  for (const entry of ALLOWED_PATTERNS) {
    if (entry.pattern.test(path)) {
      return {
        allowed: true,
        category: entry.category,
        sourceType: entry.category,
      };
    }
  }

  return { allowed: false, reason: 'outside-allowlist' };
}
