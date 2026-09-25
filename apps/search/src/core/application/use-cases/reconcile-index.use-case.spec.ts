import {
  SEARCH_RESOURCE_TYPES,
  SearchDocument,
} from '../../domain/search-document.entity';
import { DomainError } from '../../errors/domain-error';
import type { SearchIndexRepository } from '../ports/search-index.repository';
import {
  type SearchSourceRepository,
  type SearchSourcePage,
} from '../ports/search-source.repository';
import { ReconcileIndexUseCase } from './reconcile-index.use-case';

const doc = (resourceId: string, updatedAt: string): SearchDocument =>
  SearchDocument.create({
    tenantId: 'tenant-1',
    resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
    resourceId,
    fields: { name: resourceId },
    updatedAt: new Date(updatedAt),
  });

function buildHarness(sourcePages: SearchSourcePage[]) {
  const sourceRepository: SearchSourceRepository = {
    listForTenant: jest.fn().mockImplementation(async () => {
      return sourcePages.shift() ?? { documents: [], hasMore: false };
    }),
    listTenantIds: jest.fn(),
  };
  const indexRepository: SearchIndexRepository = {
    upsert: jest.fn(),
    byResource: jest.fn(),
    delete: jest.fn(),
    bulkUpsert: jest.fn(),
    countByTenant: jest.fn(),
  };

  const useCase = new ReconcileIndexUseCase(sourceRepository, indexRepository);

  return { useCase, sourceRepository, indexRepository };
}

describe('ReconcileIndexUseCase', () => {
  it('re-upserts source documents missing from the index', async () => {
    const missing = doc('project-1', '2026-09-20T10:00:00.000Z');
    const h = buildHarness([{ documents: [missing], hasMore: false }]);
    (h.indexRepository.byResource as jest.Mock).mockResolvedValue(null);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    expect(result).toEqual({ scanned: 1, repaired: 1, maxLagSeconds: 0 });
    expect(h.indexRepository.upsert).toHaveBeenCalledWith(missing);
  });

  it('re-upserts stale index entries (source updatedAt newer)', async () => {
    const source = doc('project-1', '2026-09-20T12:00:00.000Z');
    const stale = doc('project-1', '2026-09-20T10:00:00.000Z');
    const h = buildHarness([{ documents: [source], hasMore: false }]);
    (h.indexRepository.byResource as jest.Mock).mockResolvedValue(stale);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    expect(result.repaired).toBe(1);
    expect(h.indexRepository.upsert).toHaveBeenCalledWith(source);
  });

  it('skips documents already up-to-date in the index', async () => {
    const current = doc('project-1', '2026-09-20T10:00:00.000Z');
    const h = buildHarness([{ documents: [current], hasMore: false }]);
    (h.indexRepository.byResource as jest.Mock).mockResolvedValue(current);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    expect(result).toEqual({ scanned: 1, repaired: 0, maxLagSeconds: 0 });
    expect(h.indexRepository.upsert).not.toHaveBeenCalled();
  });

  it('paginates over the source until hasMore is false', async () => {
    const h = buildHarness([
      {
        documents: [doc('project-1', '2026-09-20T10:00:00.000Z')],
        hasMore: true,
      },
      {
        documents: [doc('project-2', '2026-09-20T10:00:00.000Z')],
        hasMore: false,
      },
    ]);
    (h.indexRepository.byResource as jest.Mock).mockResolvedValue(null);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 1 });

    expect(result).toEqual({ scanned: 2, repaired: 2, maxLagSeconds: 0 });
    expect(h.sourceRepository.listForTenant).toHaveBeenCalledTimes(2);
    expect(h.sourceRepository.listForTenant).toHaveBeenNthCalledWith(
      1,
      'tenant-1',
      0,
      1,
    );
    expect(h.sourceRepository.listForTenant).toHaveBeenNthCalledWith(
      2,
      'tenant-1',
      1,
      1,
    );
    expect(h.indexRepository.upsert).toHaveBeenCalledTimes(2);
  });

  it('terminates when the source returns an empty page flagged hasMore', async () => {
    const h = buildHarness([{ documents: [], hasMore: true }]);
    (h.indexRepository.byResource as jest.Mock).mockResolvedValue(null);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    expect(result).toEqual({ scanned: 0, repaired: 0, maxLagSeconds: 0 });
    expect(h.sourceRepository.listForTenant).toHaveBeenCalledTimes(1);
  });

  it('skips documents that do not belong to the reconciled tenant', async () => {
    const foreign = SearchDocument.create({
      tenantId: 'tenant-2',
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId: 'project-9',
      fields: { name: 'acme' },
      updatedAt: new Date('2026-09-20T10:00:00.000Z'),
    });
    const h = buildHarness([{ documents: [foreign], hasMore: false }]);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    expect(result).toEqual({ scanned: 0, repaired: 0, maxLagSeconds: 0 });
    expect(h.indexRepository.byResource).not.toHaveBeenCalled();
    expect(h.indexRepository.upsert).not.toHaveBeenCalled();
  });

  it('propagates an index read failure to the caller (worker retry)', async () => {
    const current = doc('project-1', '2026-09-20T10:00:00.000Z');
    const h = buildHarness([{ documents: [current], hasMore: false }]);
    (h.indexRepository.byResource as jest.Mock).mockRejectedValue(
      new Error('es unavailable'),
    );

    await expect(
      h.useCase.execute({ tenantId: 'tenant-1', limit: 50 }),
    ).rejects.toThrow('es unavailable');
    expect(h.indexRepository.upsert).not.toHaveBeenCalled();
  });

  it('rejects a non-positive limit', async () => {
    const h = buildHarness([]);

    await expect(
      h.useCase.execute({ tenantId: 'tenant-1', limit: 0 }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      h.useCase.execute({ tenantId: 'tenant-1', limit: -1 }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(h.sourceRepository.listForTenant).not.toHaveBeenCalled();
  });

  it('rejects a blank tenantId', async () => {
    const h = buildHarness([]);

    await expect(
      h.useCase.execute({ tenantId: '', limit: 50 }),
    ).rejects.toMatchObject({ code: 'RECONCILE.INVALID_TENANT' });
    await expect(
      h.useCase.execute({ tenantId: '   ', limit: 50 }),
    ).rejects.toMatchObject({ code: 'RECONCILE.INVALID_TENANT' });
    expect(h.sourceRepository.listForTenant).not.toHaveBeenCalled();
  });

  it('reports a zero lag and skips the upsert when the index is newer than the source', async () => {
    const source = doc('project-1', '2026-09-20T10:00:00.000Z');
    const newerIndex = doc('project-1', '2026-09-20T12:00:00.000Z');
    const h = buildHarness([{ documents: [source], hasMore: false }]);
    (h.indexRepository.byResource as jest.Mock).mockResolvedValue(newerIndex);

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    expect(result).toEqual({ scanned: 1, repaired: 0, maxLagSeconds: 0 });
    expect(h.indexRepository.upsert).not.toHaveBeenCalled();
  });

  it('reports the maximum observed lag across the scanned documents', async () => {
    const h = buildHarness([
      {
        documents: [
          doc('project-1', '2026-09-20T12:00:00.000Z'),
          doc('project-2', '2026-09-20T12:00:10.000Z'),
        ],
        hasMore: false,
      },
    ]);
    (h.indexRepository.byResource as jest.Mock).mockImplementation(
      async (_tenant: string, _type: string, resourceId: string) =>
        doc(resourceId, '2026-09-20T10:00:00.000Z'),
    );

    const result = await h.useCase.execute({ tenantId: 'tenant-1', limit: 50 });

    // 2h for project-1 (2:00:00 - 0:00:00) drives the max; project-2 is
    // 2h00m10s behind and both are repaired.
    expect(result.maxLagSeconds).toBe(7210);
    expect(result).toEqual({ scanned: 2, repaired: 2, maxLagSeconds: 7210 });
    expect(h.indexRepository.upsert).toHaveBeenCalledTimes(2);
  });
});