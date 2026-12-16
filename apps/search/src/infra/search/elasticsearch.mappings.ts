import type { Client } from '@elastic/elasticsearch';

// Strict root mapping: every indexed document is produced by our adapter, so
// any unknown top-level field is a bug and must fail loudly instead of
// exploding the mapping. `fields` stays dynamic to hold arbitrary resource
// payloads; `search_text` is the only full-text field searched.
export const SEARCH_DOCUMENT_MAPPINGS = {
  dynamic: 'strict',
  properties: {
    tenantId: { type: 'keyword' },
    resourceType: { type: 'keyword' },
    resourceId: { type: 'keyword' },
    updatedAt: { type: 'date' },
    search_text: { type: 'text' },
    fields: { type: 'object', dynamic: true },
  },
} as const;

export interface SearchIndexSettings {
  numberOfShards: number;
  numberOfReplicas: number;
  refreshInterval: string;
}

export const DEFAULT_SEARCH_INDEX_SETTINGS: SearchIndexSettings = {
  numberOfShards: 1,
  numberOfReplicas: 1,
  refreshInterval: '1s',
};

function buildIndexTemplateBody(settings: SearchIndexSettings): {
  settings: Record<string, unknown>;
  mappings: typeof SEARCH_DOCUMENT_MAPPINGS;
} {
  return {
    settings: {
      number_of_shards: settings.numberOfShards,
      number_of_replicas: settings.numberOfReplicas,
      refresh_interval: settings.refreshInterval,
    },
    mappings: SEARCH_DOCUMENT_MAPPINGS,
  };
}

export interface EnsureSearchIndexOptions {
  /**
   * Invoked when the index template upsert fails. Index creation continues
   * (best-effort) but the caller can surface the failure (warning) so a
   * misconfigured cluster does not silently create an index without settings.
   */
  onTemplateError?: (error: unknown) => void;
}

export async function ensureSearchIndex(
  client: Client,
  index: string,
  settings: SearchIndexSettings = DEFAULT_SEARCH_INDEX_SETTINGS,
  options: EnsureSearchIndexOptions = {},
): Promise<void> {
  const templateName = `${index}_template`;
  try {
    await client.indices.putIndexTemplate({
      name: templateName,
      index_patterns: [`${index}*`],
      template: buildIndexTemplateBody(settings),
      priority: 100,
    } as never);
  } catch (error) {
    // Best effort: a missing/insufficient template API must not block boot,
    // but the caller can log it so the misconfiguration stays visible.
    options.onTemplateError?.(error);
  }

  const exists = await client.indices.exists({ index });
  if (exists) {
    return;
  }
  try {
    await client.indices.create({
      index,
      mappings: SEARCH_DOCUMENT_MAPPINGS,
      settings: {
        number_of_shards: settings.numberOfShards,
        number_of_replicas: settings.numberOfReplicas,
        refresh_interval: settings.refreshInterval,
      },
    } as never);
  } catch (error) {
    // Multi-process startup (HTTP + worker) can race on the create: another
    // process winning the race is not an error for us.
    if (isResourceAlreadyExistsError(error)) {
      return;
    }
    throw error;
  }
}

function isResourceAlreadyExistsError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const meta = (error as { meta?: { body?: { error?: { type?: string } } } }).meta;
  return meta?.body?.error?.type === 'resource_already_exists_exception';
}

// Concatenates every scalar value of the resource fields into a single
// lowercase searchable text (the adapter-side counterpart of `search_text`).
export function flattenFieldsToText(
  fields: Record<string, unknown>,
): string {
  const parts: string[] = [];
  appendValues(parts, Object.values(fields));
  return parts.join(' ').trim();
}

function appendValues(parts: string[], values: unknown[]): void {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        parts.push(trimmed.toLowerCase());
      }
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      parts.push(String(value));
    } else if (Array.isArray(value)) {
      appendValues(parts, value);
    } else if (value !== null && typeof value === 'object') {
      appendValues(parts, Object.values(value as Record<string, unknown>));
    }
  }
}