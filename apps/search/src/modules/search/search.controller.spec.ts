import { SEARCH_RESOURCE_TYPES } from '../../core/domain/search-document.entity';
import { DeleteIndexedResourceUseCase } from '../../core/application/use-cases/delete-indexed-resource.use-case';
import { ReconcileIndexUseCase } from '../../core/application/use-cases/reconcile-index.use-case';
import { SearchUseCase } from '../../core/application/use-cases/search.use-case';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { SearchController } from './search.controller';

describe('SearchController', () => {
  it('applies the owner/admin RBAC metadata to the write endpoints only', () => {
    expect(Reflect.getMetadata('roles', SearchController.prototype.reindex)).toEqual([
      'owner',
      'admin',
    ]);
    expect(
      Reflect.getMetadata('roles', SearchController.prototype.removeResource),
    ).toEqual(['owner', 'admin']);
    expect(Reflect.getMetadata('roles', SearchController.prototype.search)).toBeUndefined();
  });

  it('returns 204 No Content on the DELETE endpoint', () => {
    expect(
      Reflect.getMetadata(HTTP_CODE_METADATA, SearchController.prototype.removeResource),
    ).toBe(204);
  });
});

describe('SearchController', () => {
  const search = jest.fn();
  const reconcile = jest.fn();
  const remove = jest.fn();

  const controller = new SearchController(
    { execute: search } as unknown as SearchUseCase,
    { execute: reconcile } as unknown as ReconcileIndexUseCase,
    { execute: remove } as unknown as DeleteIndexedResourceUseCase,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('search', () => {
    it('forwards tenantId, query, limit and from to the use case', async () => {
      search.mockResolvedValue({
        items: [{ resourceId: 'u1' }],
        total: 1,
        nextFrom: null,
      });

      const result = await controller.search(
        { q: 'alice', limit: 20, from: 0 },
        'tenant-a',
      );

      expect(search).toHaveBeenCalledWith({
        tenantId: 'tenant-a',
        query: 'alice',
        limit: 20,
        from: 0,
      });
      expect(result.total).toBe(1);
    });

    it('falls back to an empty tenantId when the header is missing', async () => {
      search.mockResolvedValue({ items: [], total: 0, nextFrom: null });

      await controller.search({ q: 'ab', limit: 20, from: 0 }, undefined);

      expect(search).toHaveBeenCalledWith({
        tenantId: '',
        query: 'ab',
        limit: 20,
        from: 0,
      });
    });
  });

  describe('reindex', () => {
    it('invokes the reconciliation use case with the tenant and page size', async () => {
      reconcile.mockResolvedValue({ scanned: 10, repaired: 2 });

      const result = await controller.reindex({ limit: 50 }, 'tenant-a');

      expect(reconcile).toHaveBeenCalledWith({
        tenantId: 'tenant-a',
        limit: 50,
      });
      expect(result).toEqual({ scanned: 10, repaired: 2 });
    });
  });

  describe('removeResource', () => {
    it('deletes the resource scoped by tenant', async () => {
      await controller.removeResource(
        {
          resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
          resourceId: 'p1',
        },
        'tenant-a',
      );

      expect(remove).toHaveBeenCalledWith({
        tenantId: 'tenant-a',
        resourceType: 'project',
        resourceId: 'p1',
      });
    });
  });
});