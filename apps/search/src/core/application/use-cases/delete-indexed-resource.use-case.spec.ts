import { SEARCH_RESOURCE_TYPES } from '../../domain/search-document.entity';
import { DomainError } from '../../errors/domain-error';
import type { SearchIndexRepository } from '../ports/search-index.repository';
import { DeleteIndexedResourceUseCase } from './delete-indexed-resource.use-case';

async function captureError(execute: Promise<unknown>): Promise<DomainError> {
  try {
    await execute;
    throw new Error('Expected the promise to reject');
  } catch (error) {
    return error as DomainError;
  }
}

describe('DeleteIndexedResourceUseCase', () => {
  const deleteMock = jest.fn();
  const indexRepository: SearchIndexRepository = {
    upsert: jest.fn(),
    byResource: jest.fn(),
    delete: deleteMock,
    bulkUpsert: jest.fn(),
    countByTenant: jest.fn(),
  };

  const useCase = new DeleteIndexedResourceUseCase(indexRepository);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deletes a document scoped by tenantId', async () => {
    await useCase.execute({
      tenantId: 'tenant-a',
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId: 'project-1',
    });

    expect(deleteMock).toHaveBeenCalledWith(
      'tenant-a',
      'project',
      'project-1',
    );
  });

  it('rejects an empty tenantId', async () => {
    const error = await captureError(
      useCase.execute({
        tenantId: '   ',
        resourceType: 'user',
        resourceId: 'u1',
      }),
    );

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('SEARCH.DELETE.INVALID_TENANT');
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it('rejects an unsupported resource type', async () => {
    const error = await captureError(
      useCase.execute({
        tenantId: 'tenant-a',
        resourceType: 'billing',
        resourceId: 'u1',
      }),
    );

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('SEARCH.DELETE.INVALID_RESOURCE_TYPE');
    expect(error.message).toContain('user, project, invoice, subscription');
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it('rejects an empty resourceId', async () => {
    const error = await captureError(
      useCase.execute({
        tenantId: 'tenant-a',
        resourceType: 'project',
        resourceId: '  ',
      }),
    );

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('SEARCH.DELETE.INVALID_RESOURCE_ID');
    expect(deleteMock).not.toHaveBeenCalled();
  });
});