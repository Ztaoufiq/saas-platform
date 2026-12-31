import { loadRootEnvFile } from '../infrastructure/config/env-file.js';
import { loadRagConfig, type RagConfig } from '../infrastructure/config/rag-config.js';
import { GitDocumentDiscovery } from '../infrastructure/discovery/git-document-discovery.js';
import { FsDocumentReader } from '../infrastructure/discovery/fs-document-reader.js';
import { MarkdownParser } from '../infrastructure/parsing/markdown-parser.js';
import { SemanticChunker } from '../infrastructure/chunking/semantic-chunker.js';
import { SecretScanner } from '../infrastructure/security/secret-scanner.js';
import { DeterministicEmbeddingProvider } from '../infrastructure/embeddings/deterministic-embedding.provider.js';
import { OllamaEmbeddingProvider } from '../infrastructure/embeddings/ollama-embedding.provider.js';
import { PgKnowledgeRepository } from '../infrastructure/postgres/pg-knowledge.repository.js';
import { InMemoryKnowledgeRepository } from '../infrastructure/memory/in-memory-knowledge.repository.js';
import type { EmbeddingProvider } from '../application/ports/embedding-provider.js';
import type { KnowledgeRepository } from '../application/ports/knowledge-repository.js';
import { SyncKnowledgeUseCase } from '../application/ingestion/sync-knowledge.use-case.js';
import { RebuildIndexUseCase } from '../application/ingestion/rebuild-index.use-case.js';
import { RetrieveKnowledgeUseCase } from '../application/retrieval/retrieve-knowledge.use-case.js';
import { EvaluateRetrievalUseCase } from '../application/evaluation/evaluate-retrieval.use-case.js';
import type { RetrieveOptions } from '../application/retrieval/retrieve-knowledge.use-case.js';

export type RagCommand = 'sync' | 'index' | 'status' | 'rebuild' | 'search' | 'eval' | 'help';

export interface ParsedCliArgs {
  readonly command: RagCommand;
  readonly query?: string;
  readonly provider?: string;
  readonly category?: string;
  readonly documentPath?: string;
  readonly sourceType?: string;
  readonly embeddingModel?: string;
  readonly topK?: number;
  readonly strict: boolean;
}

export interface RagRuntime {
  readonly config: RagConfig;
  readonly repository: KnowledgeRepository;
  readonly sync: SyncKnowledgeUseCase;
  readonly rebuild: RebuildIndexUseCase;
  readonly retrieve: RetrieveKnowledgeUseCase;
  readonly evaluate: EvaluateRetrievalUseCase;
  close(): Promise<void>;
}

export interface CliIO {
  readonly stdout?: (line: string) => void;
  readonly stderr?: (line: string) => void;
  readonly loadEnv?: () => void;
  readonly buildRuntime?: (config: RagConfig) => RagRuntime;
}

export const USAGE = [
  'Usage: npm run rag:<command> -- [options]',
  'Commands: sync | index | status | rebuild | search | eval',
  'Options:',
  '  --query "<text>"            Query text for search',
  '  --provider <name>           Override embedding provider (eval only)',
  '  --category <name>           Filter by document category',
  '  --documentPath <path>       Filter by document path',
  '  --sourceType <name>         Filter by source type',
  '  --embeddingModel <name>     Filter by embedding model',
  '  --topK <number>             Maximum number of hits',
  '  --strict                    Fail eval when a question or integrity check fails',
].join('\n');

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const [rawCommand, ...rest] = argv;
  const command = (rawCommand ?? 'help').toLowerCase() as RagCommand;
  if (!['sync', 'index', 'status', 'rebuild', 'search', 'eval', 'help'].includes(command)) {
    throw new Error(`Unknown RAG command "${String(rawCommand)}".\n${USAGE}`);
  }

  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (token === undefined) {
      continue;
    }
    if (token === '--') {
      positional.push(...rest.slice(index + 1));
      break;
    }
    if (token === '--strict') {
      flags.strict = true;
      continue;
    }
    if (token.startsWith('--')) {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`Missing value for option ${token}.`);
      }
      flags[token.slice(2)] = value;
      index += 1;
      continue;
    }
    positional.push(token);
  }

  const query = typeof flags.query === 'string' ? flags.query : positional.join(' ').trim();
  const topKRaw = typeof flags.topK === 'string' ? flags.topK : undefined;
  const topK = topKRaw === undefined ? undefined : Number(topKRaw);
  if (topK !== undefined && (!Number.isInteger(topK) || topK < 1)) {
    throw new Error(`Invalid --topK value "${String(topKRaw)}".`);
  }

  return {
    command,
    ...(query.length > 0 ? { query } : {}),
    ...(typeof flags.provider === 'string' ? { provider: flags.provider } : {}),
    ...(typeof flags.category === 'string' ? { category: flags.category } : {}),
    ...(typeof flags.documentPath === 'string' ? { documentPath: flags.documentPath } : {}),
    ...(typeof flags.sourceType === 'string' ? { sourceType: flags.sourceType } : {}),
    ...(typeof flags.embeddingModel === 'string' ? { embeddingModel: flags.embeddingModel } : {}),
    ...(topK === undefined ? {} : { topK }),
    strict: flags.strict === true,
  };
}

export interface BuildRuntimeOptions {
  readonly useInMemoryRepository?: boolean;
}

export function buildRagRuntime(
  config: RagConfig,
  options: BuildRuntimeOptions = {},
): RagRuntime {
  const discovery = new GitDocumentDiscovery(config.repoRoot);
  const reader = new FsDocumentReader(config.repoRoot);
  const parser = new MarkdownParser();
  const chunker = new SemanticChunker({
    maxTokens: config.chunkTokens,
    overlapTokens: config.chunkOverlap,
  });
  const secretScanner = new SecretScanner();
  const embeddingProvider: EmbeddingProvider =
    config.providerKind === 'deterministic'
      ? new DeterministicEmbeddingProvider()
      : new OllamaEmbeddingProvider(config.embeddingSpec, {
          ollamaUrl: config.ollamaUrl,
          timeoutMs: config.ollamaTimeoutMs,
        });
  const repository =
    options.useInMemoryRepository === true
      ? new InMemoryKnowledgeRepository(config.embeddingSpec)
      : PgKnowledgeRepository.fromDatabaseUrl(config.databaseUrl);

  const sync = new SyncKnowledgeUseCase({
    discovery,
    reader,
    parser,
    chunker,
    secretScanner,
    embeddingProvider,
    repository,
  });
  const rebuild = new RebuildIndexUseCase({
    repository,
    embeddingProvider,
    sync,
  });
  const retrieve = new RetrieveKnowledgeUseCase({
    embeddingProvider,
    repository,
    thresholds: config.thresholds,
  });
  const evaluate = new EvaluateRetrievalUseCase({
    retrieve,
    repository,
    discovery,
    reader,
    embeddingProvider,
  });

  return {
    config,
    repository,
    sync,
    rebuild,
    retrieve,
    evaluate,
    close: () => repository.close(),
  };
}

export async function runCli(
  argv: readonly string[],
  io: CliIO = {},
): Promise<number> {
  const stdout = io.stdout ?? ((line: string) => process.stdout.write(`${line}\n`));
  const stderr = io.stderr ?? ((line: string) => process.stderr.write(`${line}\n`));

  try {
    const args = parseCliArgs(argv);
    if (args.command === 'help') {
      stdout(USAGE);
      return 0;
    }

    (io.loadEnv ?? loadRootEnvFile)();
    if (args.provider !== undefined && args.command !== 'eval') {
      throw new Error('--provider override is only permitted for "rag:eval".');
    }

    const config = loadRagConfig({
      allowDeterministic: args.command === 'eval',
      providerOverride: args.provider,
    });
    const useInMemoryRepository =
      args.command === 'eval' && config.providerKind === 'deterministic';
    const runtime = (
      io.buildRuntime ??
      ((cfg: RagConfig) => buildRagRuntime(cfg, { useInMemoryRepository }))
    )(config);

    try {
      switch (args.command) {
        case 'sync':
        case 'index': {
          const result = await runtime.sync.execute();
          stdout(JSON.stringify(result, null, 2));
          return 0;
        }
        case 'status': {
          const status = await runtime.repository.getStatus();
          stdout(JSON.stringify(status, null, 2));
          return 0;
        }
        case 'rebuild': {
          const result = await runtime.rebuild.execute();
          stdout(JSON.stringify(result, null, 2));
          return 0;
        }
        case 'search': {
          if (args.query === undefined) {
            throw new Error('A query is required for "rag:search".');
          }
          const options: RetrieveOptions = {
            ...(args.category === undefined ? {} : { category: args.category }),
            ...(args.documentPath === undefined ? {} : { documentPath: args.documentPath }),
            ...(args.sourceType === undefined ? {} : { sourceType: args.sourceType }),
            ...(args.embeddingModel === undefined ? {} : { embeddingModel: args.embeddingModel }),
            ...(args.topK === undefined ? {} : { topK: args.topK }),
          };
          const hits = await runtime.retrieve.execute(args.query, options);
          stdout(JSON.stringify(hits, null, 2));
          return 0;
        }
        case 'eval': {
          if (useInMemoryRepository) {
            await runtime.sync.execute();
          }
          const report = await runtime.evaluate.execute(
            args.topK === undefined ? {} : { topK: args.topK },
          );
          if (useInMemoryRepository) {
            stderr(
              'Deterministic eval used an ephemeral in-memory index: pipeline validation only; calibrate thresholds with bge-m3 via Ollama and rag-postgres.',
            );
          }
          stdout(JSON.stringify(report, null, 2));
          if (
            args.strict &&
            (report.questions.some((question) => !question.passed) ||
              report.integrity.staleDocuments.length > 0 ||
              report.integrity.indexedDeletedPaths.length > 0)
          ) {
            return 1;
          }
          return 0;
        }
        default:
          stdout(USAGE);
          return 0;
      }
    } finally {
      await runtime.close();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stderr(`Error: ${message}`);
    return 1;
  }
}

if (require.main === module) {
  void runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
