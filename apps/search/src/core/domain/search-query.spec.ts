import { DomainError } from '../errors/domain-error';
import { MAX_SEARCH_FROM, SearchQuery } from './search-query';

describe('SearchQuery', () => {
  it('creates a normalized query (trimmed tenantId and query)', () => {
    const query = SearchQuery.create({
      tenantId: '  tenant-1  ',
      query: '  acme  ',
      limit: 20,
      from: 0,
    });

    expect(query.tenantId).toBe('tenant-1');
    expect(query.query).toBe('acme');
    expect(query.limit).toBe(20);
    expect(query.from).toBe(0);
  });

  it('rejects an empty tenantId', () => {
    expect(() =>
      SearchQuery.create({ tenantId: '   ', query: 'acme', limit: 20, from: 0 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_TENANT' }));
  });

  it('rejects a query shorter than 2 characters after trim', () => {
    expect(() =>
      SearchQuery.create({ tenantId: 'tenant-1', query: ' a ', limit: 20, from: 0 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_QUERY' }));
  });

  it('rejects an out-of-range or non-integer limit', () => {
    expect(() =>
      SearchQuery.create({ tenantId: 'tenant-1', query: 'acme', limit: 0, from: 0 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_LIMIT' }));
    expect(() =>
      SearchQuery.create({ tenantId: 'tenant-1', query: 'acme', limit: 101, from: 0 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_LIMIT' }));
    expect(() =>
      SearchQuery.create({ tenantId: 'tenant-1', query: 'acme', limit: 1.5, from: 0 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_LIMIT' }));
  });

  it('rejects a negative or non-integer from', () => {
    expect(() =>
      SearchQuery.create({ tenantId: 'tenant-1', query: 'acme', limit: 20, from: -1 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_FROM' }));
    expect(() =>
      SearchQuery.create({ tenantId: 'tenant-1', query: 'acme', limit: 20, from: 1.2 }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_FROM' }));
  });

  it('rejects from above MAX_SEARCH_FROM', () => {
    expect(() =>
      SearchQuery.create({
        tenantId: 'tenant-1',
        query: 'acme',
        limit: 20,
        from: MAX_SEARCH_FROM + 1,
      }),
    ).toThrow(expect.objectContaining({ code: 'SEARCH.INVALID_FROM' }));
  });

  it('accepts the boundary values', () => {
    const query = SearchQuery.create({
      tenantId: 'tenant-1',
      query: 'ab',
      limit: 100,
      from: MAX_SEARCH_FROM,
    });

    expect(query.query).toBe('ab');
    expect(query.limit).toBe(100);
    expect(query.from).toBe(MAX_SEARCH_FROM);
  });

  it('throws DomainError instances', () => {
    try {
      SearchQuery.create({ tenantId: '', query: 'acme', limit: 20, from: 0 });
      throw new Error('expected');
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
    }
  });
});
