import type { Client } from '@elastic/elasticsearch';
import {
  SearchDocument,
  type SearchResourceType,
} from '../../core/domain/search-document.entity';
import type { TenantId } from '../../core/domain/tenant-id';
import { SearchIndexError } from '../../core/errors/search-index.error';
import type { SearchIndexRepository } from '../../core/application/ports/search-index.repository';
import {
  type ElasticSource,
  isSearchResourceType,
  parseElasticUpdatedAt,
} from './elasticsearch.document';
import { flattenFieldsToText } from './elasticsearch.mappings';

function isNotFoundError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'statusCode' in error &&
    (error as { statusCode?: number }).statusCode === 404
  );
}

export class ElasticSearchIndexRepository implements SearchIndexRepository {
  constructor(
    private readonly client: Client,
    private readonly index: string,
  ) {}

  async upsert(document: SearchDocument): Promise<void> {
    await this.withIndexError(
      this.client.index({
        index: this.index,
        // Stable `_id`: re-indexing always overwrites the same document and
        // never leaks out of the tenant shard.
        id: document.resourceKey(),
        document: this.toSource(document),
      }),
      'upsert',
    );
  }

  async byResource(
    tenantId: TenantId,
    resourceType: SearchResourceType,
    resourceId: string,
  ): Promise<SearchDocument | null> {
    const id = `${tenantId}:${resourceType}:${resourceId}`;
    try {
      const response = await this.client.get<ElasticSource>({
        index: this.index,
        id,
      });
      return this.toDocument(response._source);
    } catch (error) {
      if (isNotFoundError(error)) {
        return null;
      }
      throw new SearchIndexError(
        `search index read failed (byResource ${id}): ${this.message(error)}`,
        error,
      );
    }
  }

  async delete(
    tenantId: TenantId,
    resourceType: SearchResourceType,
    resourceId: string,
  ): Promise<void> {
    // A delete on a document (or index) that does not exist is a nominal
    // no-op, not an error: ignoring 404 avoids pointless worker retries →
    // dead-letters.
    try {
      await this.client.delete({
        index: this.index,
        id: `${tenantId}:${resourceType}:${resourceId}`,
      });
    } catch (error) {
      if (isNotFoundError(error)) {
        return;
      }
      throw new SearchIndexError(
        `search index delete failed: ${this.message(error)}`,
        error,
      );
    }
  }

  async bulkUpsert(documents: SearchDocument[]): Promise<void> {
    if (documents.length === 0) {
      return;
    }
    const operations = documents.flatMap((document) => [
      {
        index: { _index: this.index, _id: document.resourceKey() },
      },
      this.toSource(document),
    ]);

    let response: { errors: boolean; items: Array<{ index?: { error?: { reason?: string } } }> };
    try {
      response = (await this.client.bulk({ operations })) as {
        errors: boolean;
        items: Array<{ index?: { error?: { reason?: string } } }>;
      };
    } catch (error) {
      throw new SearchIndexError(
        `search bulk upsert failed: ${this.message(error)}`,
        error,
      );
    }

    if (response.errors) {
      const reasons = response.items
        .filter((item) => item.index?.error)
        .map((item) => item.index?.error?.reason ?? 'unknown reason')
        .join('; ');
      throw new SearchIndexError(`search bulk upsert partial failure: ${reasons}`);
    }
  }

  async countByTenant(tenantId: TenantId): Promise<number> {
    const response = (await this.withIndexError(
      this.client.count({ index: this.index, query: { term: { tenantId } } }),
      'count',
    )) as { count: number };
    return response.count;
  }

  private toSource(document: SearchDocument): ElasticSource {
    return {
      tenantId: document.tenantId,
      resourceType: document.resourceType,
      resourceId: document.resourceId,
      updatedAt: document.updatedAt.toISOString(),
      fields: document.fields,
      search_text: flattenFieldsToText(document.fields),
    };
  }

  private toDocument(source: ElasticSource | undefined): SearchDocument {
    if (!source) {
      throw new SearchIndexError('search index returned an empty document');
    }
    if (!isSearchResourceType(source.resourceType)) {
      throw new SearchIndexError(
        `search index returned an unsupported resourceType: ${String(source.resourceType)}`,
      );
    }
    try {
      return SearchDocument.create({
        tenantId: source.tenantId,
        resourceType: source.resourceType,
        resourceId: source.resourceId,
        fields: source.fields,
        updatedAt: parseElasticUpdatedAt(source.updatedAt),
      });
    } catch {
      throw new SearchIndexError('search index returned a malformed document');
    }
  }

  private async withIndexError<T>(
    promise: Promise<T>,
    action: string,
  ): Promise<T> {
    try {
      return await promise;
    } catch (error) {
      throw new SearchIndexError(
        `search index ${action} failed: ${this.message(error)}`,
        error,
      );
    }
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}