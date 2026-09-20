import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Client } from '@elastic/elasticsearch';
import {
  SEARCH_INDEX_REPOSITORY,
} from '../../core/application/ports/search-index.repository';
import {
  SEARCH_QUERY_REPOSITORY,
} from '../../core/application/ports/search-query.repository';
import { SEARCH_RESOURCE_TYPES, SearchDocument } from '../../core/domain/search-document.entity';
import { ElasticsearchModule } from './elasticsearch.module';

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