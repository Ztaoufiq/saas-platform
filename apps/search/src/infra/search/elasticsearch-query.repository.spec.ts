import type { Client } from '@elastic/elasticsearch';
import type { SearchParams } from '../../core/application/ports/search-query.repository';
import { SearchIndexError } from '../../core/errors/search-index.error';
import { ElasticSearchQueryRepository } from './elasticsearch-query.repository';

const INDEX = 'search_documents';

const params: SearchParams = {
  tenantId: 'tenant-1',
  query: 'acme',
  limit: 20,
  from: 0,
};

const elasticSource = {
  tenantId: 'tenant-1',
  resourceType: 'project',
  resourceId: 'project-42',
  updatedAt: '2026-09-20T10:00:00.000Z',
  fields: { name: 'Acme Website' },
};

function buildHarness() {
  const client = {
    search: jest.fn(),
  } as unknown as Client;
  const repo = new ElasticSearchQueryRepository(client, INDEX);
  return { repo, client };
}

describe('ElasticSearchQueryRepository', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('queries with a mandatory tenantId term plus a multi_match on search_text', async () => {
    const h = buildHarness();
    (h.client.search as jest.Mock).mockResolvedValue({
      hits: {
        hits: [{ _source: elasticSource }],
        total: { value: 1, relation: 'eq' },
      },
    });

    const result = await h.repo.search(params);

    const call = (h.client.search as jest.Mock).mock.calls[0]?.[0];
    expect(call.query.bool.must[0]).toEqual({ term: { tenantId: 'tenant-1' } });
    expect(call.query.bool.must).toHaveLength(2);
    expect(call).toMatchObject({
      index: INDEX,
      query: {
        bool: {
          must: [
            { term: { tenantId: 'tenant-1' } },
            {
              multi_match: {
                query: 'acme',
                fields: ['search_text^2', 'resourceId'],
              },
            },
          ],
        },
      },
      from: 0,
      size: 20,
      track_total_hits: true,
    });
    expect(result.total).toBe(1);
    expect(result.hits[0]).toEqual({
      tenantId: 'tenant-1',
      resourceType: 'project',
      resourceId: 'project-42',
      fields: { name: 'Acme Website' },
      updatedAt: expect.any(Date),
    });
  });

  it('fails loudly if a query would be missing the tenantId term (contract guard)', async () => {
    const h = buildHarness();
    // Simulate a hypothetical implementation mistake by spying and asserting shape
    (h.client.search as jest.Mock).mockImplementation(async (body: unknown) => {
      const q = body as { query: { bool: { must: Array<Record<string, unknown>> } } };
      const hasTenantTerm = q.query.bool.must.some(
        (clause) => 'term' in clause && (clause as { term?: Record<string, string> }).term?.tenantId !== undefined,
      );
      if (!hasTenantTerm) {
        throw new Error('missing tenantId term in query');
      }
      return { hits: { hits: [], total: 0 } };
    });

    await expect(h.repo.search(params)).resolves.toBeDefined();
    const call = (h.client.search as jest.Mock).mock.calls[0]?.[0] as {
      query: { bool: { must: unknown[] } };
    };
    expect(call.query.bool.must[0]).toEqual({ term: { tenantId: 'tenant-1' } });
  });

  it('normalizes an absolute total value', async () => {
    const h = buildHarness();
    (h.client.search as jest.Mock).mockResolvedValue({
      hits: { hits: [], total: 3 },
    });

    const result = await h.repo.search(params);

    expect(result.total).toBe(3);
  });

  it('rejects a hit with an unsupported resourceType (runtime boundary)', async () => {
    const h = buildHarness();
    (h.client.search as jest.Mock).mockResolvedValue({
      hits: {
        hits: [{ _source: { ...elasticSource, resourceType: 'hack' } }],
        total: { value: 1 },
      },
    });

    await expect(h.repo.search(params)).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('rejects a malformed hit missing its source document', async () => {
    const h = buildHarness();
    (h.client.search as jest.Mock).mockResolvedValue({
      hits: { hits: [{ _source: undefined }], total: { value: 1 } },
    });

    await expect(h.repo.search(params)).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('rejects a hit with an unparseable updatedAt', async () => {
    const h = buildHarness();
    (h.client.search as jest.Mock).mockResolvedValue({
      hits: {
        hits: [{ _source: { ...elasticSource, updatedAt: 'not-a-date' } }],
        total: { value: 1 },
      },
    });

    await expect(h.repo.search(params)).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('wraps an elasticsearch failure into SearchIndexError', async () => {
    const h = buildHarness();
    (h.client.search as jest.Mock).mockRejectedValue(new Error('es down'));

    await expect(h.repo.search(params)).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('rejects an empty query before calling elasticsearch', async () => {
    const h = buildHarness();

    await expect(
      h.repo.search({ ...params, query: '   ' }),
    ).rejects.toBeInstanceOf(SearchIndexError);
    expect(h.client.search).not.toHaveBeenCalled();
  });
});