import type { TenantId } from '../../domain/tenant-id';
import { DomainError } from '../../errors/domain-error';
import type { SearchIndexRepository } from '../ports/search-index.repository';
import type { SearchSourceRepository } from '../ports/search-source.repository';

export interface ReconcileIndexResult {
  scanned: number;
  repaired: number;
  /**
   * Maximum observed index lag (source updatedAt - indexed updatedAt, in
   * seconds, floor 0) across the scanned documents that exist in the index.
   * Exported for the scheduler to feed the `search_reconcile_lag_seconds`
   * gauge (missing entries are repaired and do not contribute a value).
   */
  maxLagSeconds: number;
}

/**
 * Periodic reconciliation of the index against the source of truth: lists the
 * current source documents of a tenant and re-upserts the entries that are
 * missing in the index or whose source updatedAt is newer. Covers the
 * best-effort fan-out gap where the search queue never received an event while
 * the outbox was already marked PROCESSED.
 */
export class ReconcileIndexUseCase {
  constructor(
    private readonly sourceRepository: SearchSourceRepository,
    private readonly indexRepository: SearchIndexRepository,
  ) {}

  async execute(input: {
    tenantId: TenantId;
    limit: number;
  }): Promise<ReconcileIndexResult> {
    if (!input.tenantId || input.tenantId.trim().length === 0) {
      throw new DomainError(
        'tenantId is required',
        'RECONCILE.INVALID_TENANT',
      );
    }

    if (!Number.isInteger(input.limit) || input.limit < 1) {
      throw new DomainError(
        'limit must be a positive integer',
        'RECONCILE.INVALID_LIMIT',
      );
    }

    let from = 0;
    let scanned = 0;
    let repaired = 0;
    let maxLagSeconds = 0;

    for (;;) {
      const page = await this.sourceRepository.listForTenant(
        input.tenantId,
        from,
        input.limit,
      );

      // Guard against a corrupted port returning an empty page flagged as
      // "hasMore": without it the offset would never advance (infinite loop).
      if (page.documents.length === 0) {
        break;
      }

      for (const document of page.documents) {
        // Defensive: only touch documents of the tenant being reconciled.
        if (document.tenantId !== input.tenantId) {
          continue;
        }
        scanned += 1;
        const indexed = await this.indexRepository.byResource(
          document.tenantId,
          document.resourceType,
          document.resourceId,
        );
        if (indexed) {
          const lagSeconds = Math.max(
            0,
            (document.updatedAt.getTime() - indexed.updatedAt.getTime()) / 1000,
          );
          if (lagSeconds > maxLagSeconds) maxLagSeconds = lagSeconds;
        }
        if (!indexed || indexed.updatedAt.getTime() < document.updatedAt.getTime()) {
          await this.indexRepository.upsert(document);
          repaired += 1;
        }
      }

      if (!page.hasMore) {
        break;
      }
      from += page.documents.length;
    }

    return { scanned, repaired, maxLagSeconds };
  }
}