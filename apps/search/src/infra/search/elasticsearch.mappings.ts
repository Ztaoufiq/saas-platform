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

export async function ensureSearchIndex(
  client: Client,
  index: string,
): Promise<void> {
  const exists = await client.indices.exists({ index });
  if (exists) {
    return;
  }
  try {
    await client.indices.create({
      index,
      mappings: SEARCH_DOCUMENT_MAPPINGS,
    });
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