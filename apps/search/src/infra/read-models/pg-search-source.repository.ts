import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type {
  SearchSourcePage,
  SearchSourceRepository,
} from '../../core/application/ports/search-source.repository';
import {
  SearchDocument,
  SEARCH_RESOURCE_TYPES,
} from '../../core/domain/search-document.entity';
import type { TenantId } from '../../core/domain/tenant-id';
import { ReadInvoiceEntity } from '../read-models/read-invoice.entity';
import { ReadProjectEntity } from '../read-models/read-project.entity';
import { ReadUserEntity } from '../read-models/read-user.entity';

/**
 * Read-only source-of-truth repository for reconciliation (POST
 * /search/reindex): lists the current documents of a tenant, paginated by
 * offset, across the three indexable tables (users, projects, invoices).
 *
 * All reads are tenant-scoped (golden rule). The rows are mapped with the
 * exact same field profile as PgSourceEnricher so the reconciled index entries
 * are byte-for-byte consistent with the event-driven ones.
 *
 * Pagination note: each table is fetched with `take = from + limit` rows, then
 * the three lists are merged and sorted by (updatedAt, resourceId) before a
 * global offset slice. `hasMore` reports whether the merged page overflows the
 * requested window, which keeps `ReconcileIndexUseCase`'s scan loop bounded.
 */
@Injectable()
export class PgSearchSourceRepository implements SearchSourceRepository {
  private readonly logger = new Logger(PgSearchSourceRepository.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async listForTenant(
    tenantId: TenantId,
    from: number,
    limit: number,
  ): Promise<SearchSourcePage> {
    const take = from + limit;

    const [users, projects, invoices] = await Promise.all([
      this.fetchUsers(tenantId, take),
      this.fetchProjects(tenantId, take),
      this.fetchInvoices(tenantId, take),
    ]);

    const documents = [...users, ...projects, ...invoices]
      .sort((a, b) => {
        const timeDiff = a.updatedAt.getTime() - b.updatedAt.getTime();
        if (timeDiff !== 0) return timeDiff;
        return a.resourceId.localeCompare(b.resourceId);
      })
      .slice(from, from + limit);

    // `hasMore` must also be true when ANY table still has rows beyond the
    // truncation (`x.length === take`), otherwise a tenant with a single
    // resource type larger than one page would never be fully reconciled.
    const fetchedCount = users.length + projects.length + invoices.length;
    const hasMore =
      fetchedCount > from + limit ||
      users.length === take ||
      projects.length === take ||
      invoices.length === take;

    return { documents, hasMore };
  }

  /**
   * Union of the tenant ids present in the three indexable source tables,
   * deduplicated and with null/empty ids filtered out. Powers the fan-out of
   * the periodic reconciliation scheduler (SRCH-8).
   */
  async listTenantIds(): Promise<TenantId[]> {
    const tenantIds = new Set<string>();
    for (const entity of [ReadUserEntity, ReadProjectEntity, ReadInvoiceEntity]) {
      const rows = await this.dataSource
        .getRepository(entity)
        .createQueryBuilder('r')
        .select('r.tenantId', 'tenantId')
        .distinct(true)
        .getRawMany<{ tenantId: string }>();

      for (const row of rows) {
        if (typeof row?.tenantId === 'string' && row.tenantId.length > 0) {
          tenantIds.add(row.tenantId);
        }
      }
    }
    return [...tenantIds];
  }

  private async fetchUsers(
    tenantId: TenantId,
    take: number,
  ): Promise<SearchDocument[]> {
    const rows = await this.dataSource.getRepository(ReadUserEntity).find({
      where: { tenantId },
      order: { createdAt: 'ASC', id: 'ASC' },
      take,
    });
    return rows.map((user) =>
      SearchDocument.create({
        tenantId,
        resourceType: SEARCH_RESOURCE_TYPES.USER,
        resourceId: user.id,
        fields: {
          displayName: user.displayName,
          role: user.role,
        },
        updatedAt: user.createdAt,
      }),
    );
  }

  private async fetchProjects(
    tenantId: TenantId,
    take: number,
  ): Promise<SearchDocument[]> {
    const rows = await this.dataSource.getRepository(ReadProjectEntity).find({
      where: { tenantId },
      order: { updatedAt: 'ASC', id: 'ASC' },
      take,
    });
    return rows.map((project) =>
      SearchDocument.create({
        tenantId,
        resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
        resourceId: project.id,
        fields: {
          name: project.name,
          slug: project.slug,
          description: project.description,
        },
        updatedAt: project.updatedAt,
      }),
    );
  }

  private async fetchInvoices(
    tenantId: TenantId,
    take: number,
  ): Promise<SearchDocument[]> {
    const rows = await this.dataSource.getRepository(ReadInvoiceEntity).find({
      where: { tenantId },
      order: { updatedAt: 'ASC', id: 'ASC' },
      take,
    });
    return rows.map((invoice) =>
      SearchDocument.create({
        tenantId,
        resourceType: SEARCH_RESOURCE_TYPES.INVOICE,
        resourceId: invoice.id,
        fields: {
          status: invoice.status,
          amountCents: invoice.amountCents,
          currency: invoice.currency,
          description: invoice.description,
        },
        updatedAt: invoice.updatedAt,
      }),
    );
  }
}