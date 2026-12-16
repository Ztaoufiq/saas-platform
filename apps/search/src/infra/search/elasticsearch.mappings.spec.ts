import type { Client } from '@elastic/elasticsearch';
import {
  ensureSearchIndex,
  flattenFieldsToText,
  SEARCH_DOCUMENT_MAPPINGS,
} from './elasticsearch.mappings';

describe('elasticsearch mappings', () => {
  it('defines a strict root mapping with a tenantId keyword', () => {
    const mapping = SEARCH_DOCUMENT_MAPPINGS as unknown as {
      dynamic: string;
      properties: Record<string, unknown>;
    };
    expect(mapping.dynamic).toBe('strict');
    expect(mapping.properties.tenantId).toEqual({ type: 'keyword' });
    expect(mapping.properties.fields).toEqual({ type: 'object', dynamic: true });
  });

  it('flattens scalar, nested and array field values into lowercase text', () => {
    const text = flattenFieldsToText({
      name: 'Acme Website',
      isActive: true,
      count: 7,
      tags: ['Web', 'Marketing'],
      owner: { displayName: 'John DOE' },
      empty: '',
    });

    expect(text).toBe('acme website true 7 web marketing john doe');
  });

  it('creates the index only when it does not already exist', async () => {
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(false),
        create: jest.fn().mockResolvedValue(null),
        putIndexTemplate: jest.fn().mockResolvedValue(null),
      },
    } as unknown as Client;

    await ensureSearchIndex(client, 'search_documents');

    expect(client.indices.exists).toHaveBeenCalledWith({ index: 'search_documents' });
    expect(client.indices.create).toHaveBeenCalledWith({
      index: 'search_documents',
      mappings: SEARCH_DOCUMENT_MAPPINGS,
      settings: {
        number_of_shards: 1,
        number_of_replicas: 1,
        refresh_interval: '1s',
      },
    });
  });

  it('skips index creation when it already exists', async () => {
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(true),
        create: jest.fn(),
        putIndexTemplate: jest.fn().mockResolvedValue(null),
      },
    } as unknown as Client;

    await ensureSearchIndex(client, 'search_documents');

    expect(client.indices.create).not.toHaveBeenCalled();
  });

  it('tolerates a concurrent index creation race (resource already exists)', async () => {
    const raceError = Object.assign(
      new Error('resource_already_exists_exception'),
      { meta: { body: { error: { type: 'resource_already_exists_exception' } } } },
    );
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(false),
        create: jest.fn().mockRejectedValue(raceError),
        putIndexTemplate: jest.fn().mockResolvedValue(null),
      },
    } as unknown as Client;

    await expect(
      ensureSearchIndex(client, 'search_documents'),
    ).resolves.toBeUndefined();
  });

  it('derives the template name and index pattern from the configured index', async () => {
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(true),
        create: jest.fn(),
        putIndexTemplate: jest.fn().mockResolvedValue(null),
      },
    } as unknown as Client;

    await ensureSearchIndex(client, 'custom_index');

    expect(client.indices.putIndexTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'custom_index_template',
        index_patterns: ['custom_index*'],
      }),
    );
  });

  it('applies the configured shard, replica and refresh settings to both the template and the index', async () => {
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(false),
        create: jest.fn().mockResolvedValue(null),
        putIndexTemplate: jest.fn().mockResolvedValue(null),
      },
    } as unknown as Client;
    const settings = {
      numberOfShards: 3,
      numberOfReplicas: 2,
      refreshInterval: '5s',
    };

    await ensureSearchIndex(client, 'search_documents', settings);

    expect(client.indices.putIndexTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        template: expect.objectContaining({
          settings: {
            number_of_shards: 3,
            number_of_replicas: 2,
            refresh_interval: '5s',
          },
        }),
      }),
    );
    expect(client.indices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: {
          number_of_shards: 3,
          number_of_replicas: 2,
          refresh_interval: '5s',
        },
      }),
    );
  });

  it('reports template upsert failures to the caller but still creates the index', async () => {
    const onTemplateError = jest.fn();
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(false),
        create: jest.fn().mockResolvedValue(null),
        putIndexTemplate: jest.fn().mockRejectedValue(new Error('forbidden')),
      },
    } as unknown as Client;

    await ensureSearchIndex(client, 'search_documents', undefined, {
      onTemplateError,
    });

    expect(onTemplateError).toHaveBeenCalledTimes(1);
    expect(client.indices.create).toHaveBeenCalled();
  });
});