import { DomainError } from '../errors/domain-error';
import {
  SEARCH_RESOURCE_TYPES,
  SearchResourceType,
} from './search-resource-type';

describe('SearchResourceType', () => {
  it('accepts the allowed resource types', () => {
    expect(SearchResourceType.isValid(SEARCH_RESOURCE_TYPES.USER)).toBe(true);
    expect(SearchResourceType.isValid(SEARCH_RESOURCE_TYPES.PROJECT)).toBe(true);
    expect(SearchResourceType.isValid(SEARCH_RESOURCE_TYPES.INVOICE)).toBe(true);
    expect(SearchResourceType.isValid(SEARCH_RESOURCE_TYPES.SUBSCRIPTION)).toBe(true);
  });

  it('rejects unknown or non-string values', () => {
    expect(SearchResourceType.isValid('billing')).toBe(false);
    expect(SearchResourceType.isValid('')).toBe(false);
    expect(SearchResourceType.isValid(null)).toBe(false);
    expect(SearchResourceType.isValid(undefined)).toBe(false);
    expect(SearchResourceType.isValid(42)).toBe(false);
  });

  it('creates a validated resource type value', () => {
    expect(SearchResourceType.create('project')).toBe('project');
  });

  it('throws a domain error on invalid create', () => {
    let error: DomainError | undefined;
    try {
      SearchResourceType.create('billing');
    } catch (e) {
      error = e as DomainError;
    }

    expect(error).toBeInstanceOf(DomainError);
    expect(error?.code).toBe('SEARCH_DOCUMENT.INVALID_RESOURCE_TYPE');
    expect(error?.message).toContain('user, project, invoice, subscription');
  });

  it('exposes the allowed values', () => {
    expect(SearchResourceType.allowed()).toEqual([
      'user',
      'project',
      'invoice',
      'subscription',
    ]);
  });
});
