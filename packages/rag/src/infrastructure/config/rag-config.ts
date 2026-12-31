import { RagConfigurationError } from '../../domain/errors.js';
import { KNOWN_EMBEDDING_MODELS } from '../../domain/model-governance.js';
import type { EmbeddingModelSpec } from '../../domain/model-governance.js';
import type { RelevanceThresholds } from '../../domain/relevance.js';
import { findRepositoryRoot } from './env-file.js';

export type RagProviderKind = 'ollama' | 'deterministic';

interface ProviderDefinition {
  readonly kind: RagProviderKind;
  readonly defaultModel: string;
}

export const RAG_PROVIDERS: Readonly<Record<string, ProviderDefinition>> = {
  'bge-m3': { kind: 'ollama', defaultModel: 'BAAI/bge-m3' },
  'multilingual-e5-base': {
    kind: 'ollama',
    defaultModel: 'intfloat/multilingual-e5-base',
  },
  deterministic: { kind: 'deterministic', defaultModel: 'deterministic-hash-v1' },
};

export interface RagConfig {
  readonly repoRoot: string;
  readonly databaseUrl: string;
  readonly ollamaUrl: string;
  readonly ollamaTimeoutMs: number;
  readonly providerKind: RagProviderKind;
  readonly embeddingSpec: EmbeddingModelSpec;
  readonly chunkTokens: number;
  readonly chunkOverlap: number;
  readonly thresholds: RelevanceThresholds;
}

export interface LoadRagConfigOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly repoRoot?: string;
  readonly allowDeterministic?: boolean;
  readonly providerOverride?: string;
}

function readNumber(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[key]?.trim();
  if (raw === undefined || raw.length === 0) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RagConfigurationError(
      `Invalid ${key}="${raw}"; expected a number between ${min} and ${max}.`,
    );
  }
  return value;
}

export function loadRagConfig(options: LoadRagConfigOptions = {}): RagConfig {
  const env = options.env ?? process.env;
  const provider = (options.providerOverride ?? env.RAG_EMBEDDING_PROVIDER ?? 'bge-m3')
    .trim()
    .toLowerCase();
  const definition = RAG_PROVIDERS[provider];
  if (definition === undefined) {
    throw new RagConfigurationError(
      `Unknown RAG_EMBEDDING_PROVIDER="${provider}". ` +
        `Supported providers: ${Object.keys(RAG_PROVIDERS).join(', ')} ` +
        '(deterministic is restricted to tests and rag:eval).',
    );
  }
  if (definition.kind === 'deterministic' && options.allowDeterministic !== true) {
    throw new RagConfigurationError(
      'The deterministic embedding provider is restricted to tests and "npm run rag:eval -- --provider deterministic".',
    );
  }

  const model = env.RAG_EMBEDDING_MODEL?.trim() || definition.defaultModel;
  const known = KNOWN_EMBEDDING_MODELS[model];
  const explicitDimensions =
    env.RAG_EMBEDDING_DIMENSIONS?.trim() !== undefined &&
    env.RAG_EMBEDDING_DIMENSIONS.trim().length > 0
      ? readNumber(env, 'RAG_EMBEDDING_DIMENSIONS', 0, 1, 4096)
      : undefined;

  let dimensions: number;
  let queryPrefix = '';
  let passagePrefix = '';
  if (known !== undefined) {
    dimensions = known.dimensions;
    if (explicitDimensions !== undefined && explicitDimensions !== dimensions) {
      throw new RagConfigurationError(
        `RAG_EMBEDDING_DIMENSIONS=${explicitDimensions} conflicts with known model "${model}" (${dimensions} dimensions).`,
      );
    }
    queryPrefix = known.queryPrefix;
    passagePrefix = known.passagePrefix;
  } else {
    if (explicitDimensions === undefined) {
      throw new RagConfigurationError(
        `Unknown embedding model "${model}" requires explicit RAG_EMBEDDING_DIMENSIONS.`,
      );
    }
    dimensions = explicitDimensions;
  }

  const chunkTokens = readNumber(env, 'RAG_CHUNK_TOKENS', 600, 100, 4000);
  const chunkOverlap = readNumber(
    env,
    'RAG_CHUNK_OVERLAP',
    80,
    0,
    Math.floor(chunkTokens / 2),
  );

  return {
    repoRoot: options.repoRoot ?? findRepositoryRoot() ?? process.cwd(),
    databaseUrl:
      env.RAG_DATABASE_URL?.trim() ||
      'postgresql://rag:rag_local_dev@127.0.0.1:5433/rag',
    ollamaUrl: env.RAG_OLLAMA_URL?.trim() || 'http://127.0.0.1:11434',
    ollamaTimeoutMs: readNumber(env, 'RAG_OLLAMA_TIMEOUT_MS', 30_000, 1000, 300_000),
    providerKind: definition.kind,
    embeddingSpec: {
      provider,
      model,
      dimensions,
      queryPrefix,
      passagePrefix,
    },
    chunkTokens,
    chunkOverlap,
    thresholds: {
      topK: readNumber(env, 'RAG_TOP_K', 8, 1, 50),
      rrfK: readNumber(env, 'RAG_RRF_K', 60, 1, 1000),
      minRrfScore: readNumber(env, 'RAG_MIN_RRF_SCORE', 0.012, 0, 1),
      minCosineSimilarity: readNumber(
        env,
        'RAG_MIN_COSINE_SIMILARITY',
        0.25,
        -1,
        1,
      ),
      minLexicalCoverage: readNumber(env, 'RAG_MIN_LEXICAL_COVERAGE', 0.2, 0, 1),
      minMargin: readNumber(env, 'RAG_MIN_MARGIN', 0.002, 0, 1),
    },
  };
}
