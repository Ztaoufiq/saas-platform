import { Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Client } from '@elastic/elasticsearch';
import {
  SEARCH_INDEX_REPOSITORY,
} from '../../core/application/ports/search-index.repository';
import {
  SEARCH_QUERY_REPOSITORY,
} from '../../core/application/ports/search-query.repository';
import { SEARCH_RESOURCE_TYPES, SearchDocument } from '../../core/domain/search-document.entity';
import { ElasticsearchLifecycle, ElasticsearchModule } from './elasticsearch.module';

describe('ElasticsearchModule', () => {
  it('wires both repository providers to the mocked elasticsearch client', async () => {
    const client = {
      index: jest.fn().mockResolvedValue({ result: 'created' }),
      search: jest.fn().mockResolvedValue({
        hits: { hits: [], total: { value: 0 } },
      }),
    } as unknown as Client;

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), ElasticsearchModule],
    })
      .overrideProvider('ELASTICSEARCH_CLIENT')
      .useValue(client)
      .compile();

    const indexRepo = moduleRef.get(SEARCH_INDEX_REPOSITORY);
    const queryRepo = moduleRef.get(SEARCH_QUERY_REPOSITORY);

    expect(indexRepo).toBeDefined();
    expect(queryRepo).toBeDefined();

    const document = SearchDocument.create({
      tenantId: 'tenant-1',
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId: 'project-42',
      fields: { name: 'Acme' },
    });

    await indexRepo.upsert(document);
    expect(client.index).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'tenant-1:project:project-42' }),
    );

    const result = await queryRepo.search({
      tenantId: 'tenant-1',
      query: 'acme',
      limit: 10,
      from: 0,
    });
    expect(client.search).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          bool: expect.objectContaining({
            must: expect.arrayContaining([
              { term: { tenantId: 'tenant-1' } },
            ]),
          }),
        }),
      }),
    );
    expect(result.total).toBe(0);
  });
});

describe('ElasticsearchLifecycle ISM policy', () => {
  function buildLifecycle(env: Record<string, unknown>) {
    const request = jest.fn().mockResolvedValue({});
    const client = {
      indices: {
        exists: jest.fn().mockResolvedValue(true),
        create: jest.fn(),
        putIndexTemplate: jest.fn().mockResolvedValue(null),
      },
      transport: { request },
    } as unknown as Client;
    return {
      lifecycle: new ElasticsearchLifecycle(client, new ConfigService(env)),
      request,
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not call the ISM plugin when it is disabled (local default)', async () => {
    const h = buildLifecycle({ ELASTICSEARCH_INDEX: 'search_documents' });

    await expect(h.lifecycle.onModuleInit()).resolves.toBeUndefined();
    expect(h.request).not.toHaveBeenCalled();
  });

  it('creates and attaches a retention policy only when ISM is enabled', async () => {
    const h = buildLifecycle({
      ELASTICSEARCH_INDEX: 'prod_documents',
      ELASTICSEARCH_ISM_ENABLED: true,
      ELASTICSEARCH_ISM_RETENTION_DAYS: 90,
    });

    await h.lifecycle.onModuleInit();

    expect(h.request).toHaveBeenCalledTimes(2);
    expect(h.request).toHaveBeenNthCalledWith(1, {
      method: 'PUT',
      path: '/_plugins/_ism/policies/prod_documents_lifecycle',
      body: expect.objectContaining({
        policy: expect.objectContaining({
          default_state: 'hot',
          states: expect.arrayContaining([
            expect.objectContaining({
              transitions: [
                {
                  state_name: 'delete',
                  conditions: { min_index_age: '90d' },
                },
              ],
            }),
          ]),
          ism_template: [
            { index_patterns: ['prod_documents*'], priority: 100 },
          ],
        }),
      }),
    });
    expect(h.request).toHaveBeenNthCalledWith(2, {
      method: 'POST',
      path: '/_plugins/_ism/add/prod_documents',
      body: { policy_id: 'prod_documents_lifecycle' },
    });
  });

  it('warns and keeps booting when the ISM plugin is unavailable', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const h = buildLifecycle({
      ELASTICSEARCH_ISM_ENABLED: true,
    });
    h.request.mockRejectedValue(new Error('plugin not installed'));

    await expect(h.lifecycle.onModuleInit()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('ISM policy application skipped'),
    );
  });

  it('keeps booting when the policy is already attached', async () => {
    const h = buildLifecycle({ ELASTICSEARCH_ISM_ENABLED: true });
    h.request
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('policy already attached'));

    await expect(h.lifecycle.onModuleInit()).resolves.toBeUndefined();
    expect(h.request).toHaveBeenCalledTimes(2);
  });
});
