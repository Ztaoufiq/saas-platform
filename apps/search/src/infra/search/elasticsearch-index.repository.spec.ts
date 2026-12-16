import type { Client } from '@elastic/elasticsearch';
import {
  SEARCH_RESOURCE_TYPES,
  SearchDocument,
} from '../../core/domain/search-document.entity';
import { SearchIndexError } from '../../core/errors/search-index.error';
import { ElasticSearchIndexRepository } from './elasticsearch-index.repository';

const INDEX = 'search_documents';

const document = SearchDocument.create({
  tenantId: 'tenant-1',
  resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
  resourceId: 'project-42',
  fields: { name: 'Acme Website', slug: 'acme-website', tags: ['web', 'marketing'] },
  updatedAt: new Date('2026-09-20T10:00:00.000Z'),
});

function buildHarness() {
  const client = {
    index: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
    bulk: jest.fn(),
    count: jest.fn(),
  } as unknown as Client;
  const repo = new ElasticSearchIndexRepository(client, INDEX);
  return { repo, client };
}

describe('ElasticSearchIndexRepository', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('upserts with the stable tenant-scoped _id and a derived search_text', async () => {
    const h = buildHarness();
    (h.client.index as jest.Mock).mockResolvedValue({ result: 'created' });

    await h.repo.upsert(document);

    expect(h.client.index).toHaveBeenCalledWith({
      index: INDEX,
      id: 'tenant-1:project:project-42',
      document: expect.objectContaining({
        tenantId: 'tenant-1',
        resourceType: 'project',
        resourceId: 'project-42',
        updatedAt: '2026-09-20T10:00:00.000Z',
        search_text: 'acme website acme-website web marketing',
      }),
    });
  });

  it('should wrap an upsert failure into a SearchIndexError (worker retry)', async () => {
    const h = buildHarness();
    (h.client.index as jest.Mock).mockRejectedValue(new Error('connect ECONNREFUSED'));

    await expect(h.repo.upsert(document)).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('returns the document when byResource finds it', async () => {
    const h = buildHarness();
    (h.client.get as jest.Mock).mockResolvedValue({
      _source: {
        tenantId: 'tenant-1',
        resourceType: 'project',
        resourceId: 'project-42',
        updatedAt: '2026-09-20T10:00:00.000Z',
        fields: { name: 'Acme Website' },
      },
    });

    const found = await h.repo.byResource('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42');

    expect(h.client.get).toHaveBeenCalledWith({
      index: INDEX,
      id: 'tenant-1:project:project-42',
    });
    expect(found?.resourceId).toBe('project-42');
    expect(found?.tenantId).toBe('tenant-1');
    expect(found?.updatedAt.toISOString()).toBe('2026-09-20T10:00:00.000Z');
  });

  it('returns null when byResource hits a 404 (missing document)', async () => {
    const h = buildHarness();
    const notFound = new Error('document not found');
    (notFound as { statusCode?: number }).statusCode = 404;
    (h.client.get as jest.Mock).mockRejectedValue(notFound);

    const found = await h.repo.byResource('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42');

    expect(found).toBeNull();
  });

  it('wraps non-404 byResource errors into SearchIndexError', async () => {
    const h = buildHarness();
    (h.client.get as jest.Mock).mockRejectedValue(new Error('es down'));

    await expect(
      h.repo.byResource('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42'),
    ).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('rejects a stored document with an unsupported resourceType', async () => {
    const h = buildHarness();
    (h.client.get as jest.Mock).mockResolvedValue({
      _source: {
        tenantId: 'tenant-1',
        resourceType: 'hack',
        resourceId: 'project-42',
        updatedAt: '2026-09-20T10:00:00.000Z',
        fields: {},
      },
    });

    await expect(
      h.repo.byResource('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42'),
    ).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('deletes using the stable tenant-scoped _id', async () => {
    const h = buildHarness();
    (h.client.delete as jest.Mock).mockResolvedValue({ result: 'deleted' });

    await h.repo.delete('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42');

    expect(h.client.delete).toHaveBeenCalledWith({
      index: INDEX,
      id: 'tenant-1:project:project-42',
    });
  });

  it('treats a 404 delete as a no-op (document never indexed)', async () => {
    const h = buildHarness();
    const notFound = new Error('index_not_found_exception');
    (notFound as { statusCode?: number }).statusCode = 404;
    (h.client.delete as jest.Mock).mockRejectedValue(notFound);

    await expect(
      h.repo.delete('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42'),
    ).resolves.toBeUndefined();
  });

  it('wraps a non-404 delete failure into SearchIndexError', async () => {
    const h = buildHarness();
    (h.client.delete as jest.Mock).mockRejectedValue(new Error('es down'));

    await expect(
      h.repo.delete('tenant-1', SEARCH_RESOURCE_TYPES.PROJECT, 'project-42'),
    ).rejects.toBeInstanceOf(SearchIndexError);
  });

  it('skips the bulk call when no document is provided', async () => {
    const h = buildHarness();

    await h.repo.bulkUpsert([]);

    expect(h.client.bulk).not.toHaveBeenCalled();
  });

  it('bulks upserts with interleaved index actions and sources', async () => {
    const h = buildHarness();
    (h.client.bulk as jest.Mock).mockResolvedValue({ errors: false, items: [] });

    await h.repo.bulkUpsert([document]);

    expect(h.client.bulk).toHaveBeenCalledWith({
      operations: [
        { index: { _index: INDEX, _id: 'tenant-1:project:project-42' } },
        expect.objectContaining({ resourceId: 'project-42' }),
      ],
    });
  });

  it('wraps a bulk response with item errors into SearchIndexError', async () => {
    const h = buildHarness();
    (h.client.bulk as jest.Mock).mockResolvedValue({
      errors: true,
      items: [
        { index: { error: { reason: 'circuit_breaking_exception' } } },
      ],
    });

    await expect(h.repo.bulkUpsert([document])).rejects.toBeInstanceOf(
      SearchIndexError,
    );
  });

  it('counts documents per tenant with a term query', async () => {
    const h = buildHarness();
    (h.client.count as jest.Mock).mockResolvedValue({ count: 7 });

    const count = await h.repo.countByTenant('tenant-1');

    expect(count).toBe(7);
    expect(h.client.count).toHaveBeenCalledWith({
      index: INDEX,
      query: { term: { tenantId: 'tenant-1' } },
    });
  });

  it('countByTenant always includes tenantId term (isolation contract)', async () => {
    const h = buildHarness();
    (h.client.count as jest.Mock).mockResolvedValue({ count: 0 });
    await h.repo.countByTenant('tenant-xyz');
    const call = (h.client.count as jest.Mock).mock.calls[0]?.[0] as {
      query: { term: { tenantId: string } };
    };
    expect(call.query.term.tenantId).toBe('tenant-xyz');
  });
});