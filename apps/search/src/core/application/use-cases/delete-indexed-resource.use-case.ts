import { SearchResourceType } from '../../domain/search-resource-type';
import type { TenantId } from '../../domain/tenant-id';
import { DomainError } from '../../errors/domain-error';
import type { SearchIndexRepository } from '../ports/search-index.repository';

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

    if (typeof input.resourceType !== 'string' || !SearchResourceType.isValid(input.resourceType)) {
      throw new DomainError(
        `resourceType must be one of: ${SearchResourceType.allowed().join(', ')}`,
        'SEARCH.DELETE.INVALID_RESOURCE_TYPE',
      );
    }
    const resourceType = SearchResourceType.create(input.resourceType);

    const resourceId = input.resourceId.trim();
    if (resourceId.length === 0) {
      throw new DomainError(
        'resourceId is required',
        'SEARCH.DELETE.INVALID_RESOURCE_ID',
      );
    }

    await this.indexRepository.delete(tenantId, resourceType, resourceId);
  }
}
