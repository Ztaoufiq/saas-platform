import { parseCliArgs, runCli, USAGE } from '../src/interfaces/cli.js';
import type { RagRuntime } from '../src/interfaces/cli.js';
import type { RagConfig } from '../src/infrastructure/config/rag-config.js';
import { loadRagConfig } from '../src/infrastructure/config/rag-config.js';
import { InMemoryKnowledgeRepository } from './fakes.js';
import { InMemoryKnowledgeRepository as ProdInMemoryKnowledgeRepository } from '../src/infrastructure/memory/in-memory-knowledge.repository.js';
import { PgKnowledgeRepository } from '../src/infrastructure/postgres/pg-knowledge.repository.js';
import { buildRagRuntime } from '../src/interfaces/cli.js';

function makeRuntime(config: RagConfig): RagRuntime {
  const repository = new InMemoryKnowledgeRepository();
  return {
    config,
    repository,
    sync: { execute: jest.fn(async () => ({ indexedDocuments: 1 })) } as unknown as RagRuntime['sync'],
    rebuild: { execute: jest.fn(async () => ({ indexedDocuments: 2 })) } as unknown as RagRuntime['rebuild'],
    retrieve: { execute: jest.fn(async () => [{ documentPath: '.opencode/docs/architecture.md' }]) } as unknown as RagRuntime['retrieve'],
    evaluate: {
      execute: jest.fn(async () => ({
        questionCount: 1,
        recallAtK: 1,
        precisionAtK: 1,
        mrr: 1,
        provenanceValidCount: 1,
        abstainedEmptyCount: 0,
        integrity: { staleDocuments: [], indexedDeletedPaths: [] },
        questions: [{ id: 'q1', passed: true }],
      })),
    } as unknown as RagRuntime['evaluate'],
    close: jest.fn(async () => {}),
  };
}

function capture() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      stdout: (line: string) => stdout.push(line),
      stderr: (line: string) => stderr.push(line),
      loadEnv: () => {},
      buildRuntime: makeRuntime,
    },
    stdout,
    stderr,
  };
}

describe('CLI', () => {
  it('parses commands and flags', () => {
    expect(parseCliArgs(['search', '--', 'tenant', 'isolation'])).toMatchObject({
      command: 'search',
      query: 'tenant isolation',
    });
    expect(parseCliArgs(['eval', '--provider', 'deterministic', '--strict'])).toMatchObject({
      command: 'eval',
      provider: 'deterministic',
      strict: true,
    });
    expect(() => parseCliArgs(['unknown'])).toThrow(USAGE);
  });

  it('dispatches sync, status, rebuild and search', async () => {
    const syncCapture = capture();
    expect(await runCli(['sync'], syncCapture.io)).toBe(0);
    expect(syncCapture.stdout[0]).toContain('indexedDocuments');

    const statusCapture = capture();
    expect(await runCli(['status'], statusCapture.io)).toBe(0);
    expect(statusCapture.stdout[0]).toContain('meta');

    const rebuildCapture = capture();
    expect(await runCli(['rebuild'], rebuildCapture.io)).toBe(0);
    expect(rebuildCapture.stdout[0]).toContain('indexedDocuments');

    const searchCapture = capture();
    expect(await runCli(['search', 'tenant isolation'], searchCapture.io)).toBe(0);
    expect(searchCapture.stdout[0]).toContain('.opencode/docs/architecture.md');

    const emptySearch = capture();
    expect(await runCli(['search'], emptySearch.io)).toBe(1);
    expect(emptySearch.stderr[0]).toContain('query is required');
  });

  it('allows --provider deterministic only for eval', async () => {
    const rejected = capture();
    expect(await runCli(['sync', '--provider', 'deterministic'], rejected.io)).toBe(1);
    expect(rejected.stderr[0]).toContain('only permitted for "rag:eval"');

    const accepted = capture();
    const code = await runCli(['eval', '--provider', 'deterministic'], accepted.io);
    expect(code).toBe(0);
    expect(accepted.stderr[0]).toContain('calibrate thresholds with bge-m3');
    expect(accepted.stdout[0]).toContain('recallAtK');
  });

  it('refuses RAG_EMBEDDING_PROVIDER=deterministic outside eval', async () => {
    const previous = process.env.RAG_EMBEDDING_PROVIDER;
    const { io, stderr } = capture();
    try {
      process.env.RAG_EMBEDDING_PROVIDER = 'deterministic';
      expect(await runCli(['sync'], io)).toBe(1);
      expect(stderr[0]).toContain('restricted to tests');
    } finally {
      if (previous === undefined) {
        delete process.env.RAG_EMBEDDING_PROVIDER;
      } else {
        process.env.RAG_EMBEDDING_PROVIDER = previous;
      }
    }
  });

  it('loads configuration through loadRagConfig', () => {
    expect(loadRagConfig({ env: {}, repoRoot: '/workspace' }).embeddingSpec.provider).toBe('bge-m3');
  });

  it('selects the ephemeral in-memory repository only when explicitly requested', async () => {
    const config = loadRagConfig({ env: {}, repoRoot: process.cwd() });
    const memoryRuntime = buildRagRuntime(config, { useInMemoryRepository: true });
    expect(memoryRuntime.repository).toBeInstanceOf(ProdInMemoryKnowledgeRepository);
    await expect(memoryRuntime.close()).resolves.toBeUndefined();

    const pgRuntime = buildRagRuntime(config);
    expect(pgRuntime.repository).toBeInstanceOf(PgKnowledgeRepository);
    await expect(pgRuntime.close()).resolves.toBeUndefined();
  });
});
