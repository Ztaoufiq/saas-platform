import { DomainError } from '../errors/domain-error';
import {
  SEARCH_RESOURCE_TYPES,
  SearchDocument,
} from './search-document.entity';

describe('SearchDocument', () => {
  it('creates a document with the tenantId as the root and a stable key', () => {
    const doc = SearchDocument.create({
      tenantId: 'tenant-1',
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId: 'project-42',
      fields: { name: 'Acme', slug: 'acme' },
      updatedAt: new Date('2026-09-20T10:00:00.000Z'),
    });

    expect(doc.tenantId).toBe('tenant-1');
    expect(doc.resourceKey()).toBe('tenant-1:project:project-42');
  });

  it('defaults updatedAt to the creation time', () => {
    const before = new Date();
    const doc = SearchDocument.create({
      tenantId: 'tenant-1',
      resourceType: SEARCH_RESOURCE_TYPES.USER,
      resourceId: 'user-1',
      fields: {},
    });

    expect(doc.updatedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
  });

  it('rejects a document without a tenantId', () => {
    expect(() =>
      SearchDocument.create({
        tenantId: '',
        resourceType: SEARCH_RESOURCE_TYPES.USER,
        resourceId: 'user-1',
        fields: {},
      }),
    ).toThrow(DomainError);
  });

  it('rejects a document without a resourceId', () => {
    expect(() =>
      SearchDocument.create({
        tenantId: 'tenant-1',
        resourceType: SEARCH_RESOURCE_TYPES.USER,
        resourceId: '   ',
        fields: {},
      }),
    ).toThrow(DomainError);
  });
});