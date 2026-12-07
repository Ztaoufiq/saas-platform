import { DomainError } from '../errors/domain-error';

export const SEARCH_RESOURCE_TYPES = {
  USER: 'user',
  PROJECT: 'project',
  INVOICE: 'invoice',
  SUBSCRIPTION: 'subscription',
} as const;

export type SearchResourceType =
  (typeof SEARCH_RESOURCE_TYPES)[keyof typeof SEARCH_RESOURCE_TYPES];

const ALLOWED: ReadonlySet<string> = new Set(Object.values(SEARCH_RESOURCE_TYPES));

/**
 * VO (type + companion object) encapsulating the allowed search resource types.
 * - `SearchResourceType` (type): primitive string union, backward compatible.
 * - `SearchResourceType` (value): validation/factory helpers.
 */
export const SearchResourceType = {
  create(raw: string): SearchResourceType {
    if (!SearchResourceType.isValid(raw)) {
      throw new DomainError(
        `resourceType must be one of: ${SearchResourceType.allowed().join(', ')}`,
        'SEARCH_DOCUMENT.INVALID_RESOURCE_TYPE',
      );
    }
    return raw;
  },

  isValid(raw: unknown): raw is SearchResourceType {
    return typeof raw === 'string' && ALLOWED.has(raw);
  },

  allowed(): readonly SearchResourceType[] {
    return Object.values(SEARCH_RESOURCE_TYPES);
  },
} as const;

export type SearchResourceTypeValue = SearchResourceType;
