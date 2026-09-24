import type { SearchHit } from '../ports/search-query.repository';
import type { SearchQueryRepository } from '../ports/search-query.repository';
import { DomainError } from '../../errors/domain-error';
import { SearchUseCase } from './search.use-case';

const hit: SearchHit = {
  tenantId: 'tenant-1',
  resourceType: 'project',
  resourceId: 'project-42',
  fields: { name: 'Acme', slug: 'acme' },
  updatedAt: new Date('2026-09-20T10:00:00.000Z'),
};

describe('SearchUseCase', () => {
  const queryRepository: SearchQueryRepository = { search: jest.fn() };
  const useCase = new SearchUseCase(queryRepository);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('queries tenant-scoped and projects internal fields out of the response', async () => {
    (queryRepository.search as jest.Mock).mockResolvedValue({
      hits: [hit],
      total: 1,
    });

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      query: 'acme',
      limit: 20,
      from: 0,
    });

    expect(queryRepository.search).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      query: 'acme',
      limit: 20,
      from: 0,
    });
    expect(result.items).toEqual([
      {
        resourceType: 'project',
        resourceId: 'project-42',
        fields: { name: 'Acme', slug: 'acme' },
      },
    ]);
    // total exhausted -> no next cursor
    expect(result.total).toBe(1);
    expect(result.nextFrom).toBeNull();
  });

  it('returns a nextFrom cursor when more hits remain', async () => {
    (queryRepository.search as jest.Mock).mockResolvedValue({
      hits: [hit],
      total: 5,
    });

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      query: 'acme',
      limit: 20,
      from: 0,
    });

    expect(result.nextFrom).toBe(1);
  });

  it('never leaks the tenantId in the projected items', async () => {
    (queryRepository.search as jest.Mock).mockResolvedValue({
      hits: [hit],
      total: 1,
    });

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      query: 'acme',
      limit: 20,
      from: 0,
    });

    expect(JSON.stringify(result.items)).not.toContain('tenant-1');
    expect(JSON.stringify(result.items)).not.toContain('updatedAt');
  });

  it('strips internal keys at any nesting depth', async () => {
    (queryRepository.search as jest.Mock).mockResolvedValue({
      hits: [
        {
          ...hit,
          fields: {
            name: 'Acme',
            tenantId: 'tenant-1',
            updatedAt: '2026-01-01',
            nested: {
              tenantId: 'tenant-1',
              label: 'ok',
              list: [{ updatedAt: 'x' }, { keep: true }],
            },
          },
        },
      ],
      total: 1,
    });

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      query: 'acme',
      limit: 20,
      from: 0,
    });

    expect(result.items[0]?.fields).toEqual({
      name: 'Acme',
      nested: { label: 'ok', list: [{}, { keep: true }] },
    });
    expect(JSON.stringify(result.items)).not.toContain('tenant-1');
    expect(JSON.stringify(result.items)).not.toContain('updatedAt');
  });

  it('rejects an empty tenantId', async () => {
    await expect(
      useCase.execute({
        tenantId: '   ',
        query: 'acme',
        limit: 20,
        from: 0,
      }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(queryRepository.search).not.toHaveBeenCalled();
  });

  it('rejects a query shorter than 2 characters', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        query: 'a',
        limit: 20,
        from: 0,
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects an out-of-range limit', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        query: 'acme',
        limit: 101,
        from: 0,
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects a negative from offset', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        query: 'acme',
        limit: 20,
        from: -1,
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});