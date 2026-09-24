import {
  SEARCH_RESOURCE_TYPES,
  type SearchResourceType,
} from '../../domain/search-document.entity';
import type { TenantId } from '../../domain/tenant-id';
import { DomainError } from '../../errors/domain-error';
import type { SearchIndexRepository } from '../ports/search-index.repository';

const RESOURCE_TYPES: ReadonlySet<string> = new Set(
  Object.values(SEARCH_RESOURCE_TYPES),
);

function isSearchResourceType(value: string): value is SearchResourceType {
  return RESOURCE_TYPES.has(value);
}

/**
 * Removes a single document from the index (DELETE /search/resources). The
 * Elasticsearch adapter delete is idempotent: a missing document is not an
 * error, which makes the endpoint safe to retry.
 */
export class DeleteIndexedResourceUseCase {
  constructor(private readonly indexRepository: SearchIndexRepository) {}

  async execute(input: {
    tenantId: TenantId;
    resourceType: string;
    resourceId: string;
  }): Promise<void> {
    const tenantId = input.tenantId.trim();
    if (tenantId.length === 0) {
      throw new DomainError(
        'tenantId is required',
        'SEARCH.DELETE.INVALID_TENANT',
      );
    }

    if (typeof input.resourceType !== 'string' || !isSearchResourceType(input.resourceType)) {
      throw new DomainError(
        `resourceType must be one of: ${Array.from(RESOURCE_TYPES).join(', ')}`,
        'SEARCH.DELETE.INVALID_RESOURCE_TYPE',
      );
    }

    const resourceId = input.resourceId.trim();
    if (resourceId.length === 0) {
      throw new DomainError(
        'resourceId is required',
        'SEARCH.DELETE.INVALID_RESOURCE_ID',
      );
    }

    await this.indexRepository.delete(tenantId, input.resourceType, resourceId);
  }
}