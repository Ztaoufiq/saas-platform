import type { SearchDocument } from '../../domain/search-document.entity';
import type { TenantId } from '../../domain/tenant-id';

export interface SearchSourcePage {
  documents: SearchDocument[];
  hasMore: boolean;
}

/**
 * Read-only access to the source of truth (PostgreSQL) used to reconcile the
 * index: list the current documents of a tenant and re-upsert the index
 * entries that are missing or stale (profile of the PgSourceEnricher).
 */
export interface SearchSourceRepository {
  listForTenant(
    tenantId: TenantId,
    from: number,
    limit: number,
  ): Promise<SearchSourcePage>;
  /**
   * Lists every tenant that has at least one indexable source document
   * (union of the users, projects and invoices tables). Used by the periodic
   * reconciliation scheduler (SRCH-8) to fan out per-tenant reconciles.
   *
   * Known limitation: subscriptions are not an indexable source today, so an
   * index entry for a subscription is only refreshed on domain events.
   */
  listTenantIds(): Promise<TenantId[]>;
}

export const SEARCH_SOURCE_REPOSITORY = Symbol('SEARCH_SOURCE_REPOSITORY');