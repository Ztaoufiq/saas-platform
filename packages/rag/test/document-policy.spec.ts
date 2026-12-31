import {
  evaluateDocumentPolicy,
  normalizeDocumentPath,
} from '../src/domain/document-policy.js';

describe('document policy', () => {
  it.each([
    ['.opencode/docs/architecture.md', 'documentation'],
    ['.opencode/docs/adr-aws-06-eventing-sqs-sns-vs-bullmq.md', 'documentation'],
    ['.opencode/rules/security.md', 'rule'],
    ['.opencode/workflows/event-driven.md', 'workflow'],
    ['.opencode/tests/scenarios/tenant-isolation.md', 'scenario'],
    ['.opencode/skills/api-caller/SKILL.md', 'skill'],
    ['.opencode/commands/analyse.md', 'command'],
  ])('allows %s as %s', (path, category) => {
    const decision = evaluateDocumentPolicy(path);
    expect(decision.allowed).toBe(true);
    expect(decision.category).toBe(category);
    expect(decision.sourceType).toBe(category);
  });

  it.each([
    '.opencode/TASKS.md',
    '.opencode/context.md',
    '.opencode/contexts/project-context.md',
    '.opencode/contexts/session-state.md',
    '.opencode/harness.md',
    '.opencode/cheatsheet.md',
    '.opencode/agents/codegen.md',
    '.opencode/entretien.md',
    '.opencode/mcp/github.md',
    '.env',
    '.env.example',
    '.opencode/docs/.env.local',
    'package-lock.json',
    'apps/api/src/main.ts',
    'node_modules/pg/package.json',
    'dist/index.js',
    '.local/notes.md',
    'coverage/report.md',
    '.next/cache.md',
    'assets/logo.png',
    'docs/notes.txt',
    '.opencode/docs/../TASKS.md',
    '/etc/passwd',
    '.opencode/docs/adr.md\0.md',
  ])('denies %s', (path) => {
    expect(evaluateDocumentPolicy(path).allowed).toBe(false);
  });

  it('normalizes windows separators and leading ./', () => {
    expect(normalizeDocumentPath('.\\.opencode\\docs\\architecture.md')).toBe(
      '.opencode/docs/architecture.md',
    );
  });
});
