import type { DataSource } from 'typeorm';
import { SEARCH_RESOURCE_TYPES } from '../../core/domain/search-document.entity';
import { ReadInvoiceStatus } from '../read-models/read-invoice.entity';
import { ReadUserRole } from '../read-models/read-user.entity';
import { PgSearchSourceRepository } from './pg-search-source.repository';

interface FindOptions {
  where: { tenantId: string };
  take: number;
}

const users = [
  { id: 'u1', tenantId: 'tenant-a', displayName: 'Alice', role: ReadUserRole.Owner, createdAt: new Date('2026-01-01T00:00:00Z') },
  { id: 'u2', tenantId: 'tenant-a', displayName: 'Bob', role: ReadUserRole.Member, createdAt: new Date('2026-01-02T00:00:00Z') },
];

const projects = [
  { id: 'p1', tenantId: 'tenant-a', name: 'Acme', slug: 'acme', description: 'platform', updatedAt: new Date('2026-01-01T12:00:00Z') },
  { id: 'p2', tenantId: 'tenant-a', name: 'Beta', slug: 'beta', description: null, updatedAt: new Date('2026-01-03T00:00:00Z') },
];

const invoices = [
  { id: 'i1', tenantId: 'tenant-a', amountCents: 1000, currency: 'usd', status: ReadInvoiceStatus.Paid, description: 'plan', updatedAt: new Date('2026-01-02T12:00:00Z') },
];

type TableName = 'users' | 'projects' | 'invoices';

// Build a DataSource stub whose repositories return the given rows per table
// and record every `find` options object for tenant scoping assertions.
function createDataSource(
  rowsByTable: Record<TableName, unknown[]>,
): { dataSource: DataSource; calls: Record<TableName, FindOptions[]> } {
  const calls: Record<TableName, FindOptions[]> = { users: [], projects: [], invoices: [] };

  const dataSource = {
    getRepository: (entity: unknown) => {
      const className = (entity as { name?: string }).name ?? '';
      const table: TableName =
        className === 'ReadUserEntity'
          ? 'users'
          : className === 'ReadProjectEntity'
            ? 'projects'
            : 'invoices';
      return {
        find: async (options: FindOptions) => {
          calls[table].push(options);
          const filtered =
            options.where.tenantId === 'tenant-a' ? rowsByTable[table] : [];
          return filtered.slice(0, options.take) as never[];
        },
      };
    },
  } as unknown as DataSource;

  return { dataSource, calls };
}

describe('PgSearchSourceRepository', () => {
  let calls: Record<TableName, FindOptions[]>;
  let repository: PgSearchSourceRepository;

  beforeEach(() => {
    const built = createDataSource({ users, projects, invoices });
    repository = new PgSearchSourceRepository(built.dataSource);
    calls = built.calls;
  });

  it('merges all three resource types into a global (updatedAt, id) order', async () => {
    const page = await repository.listForTenant('tenant-a', 0, 10);

    expect(page.documents.map((doc) => doc.resourceId)).toEqual([
      'u1',
      'p1',
      'u2',
      'i1',
      'p2',
    ]);
    expect(page.hasMore).toBe(false);
  });

  it('applies the offset slice after the global merge', async () => {
    const page = await repository.listForTenant('tenant-a', 1, 2);

    expect(page.documents.map((doc) => doc.resourceId)).toEqual(['p1', 'u2']);
  });

  it('reports hasMore when the merged page overflows the window', async () => {
    const page = await repository.listForTenant('tenant-a', 3, 1);

    expect(page.documents.map((doc) => doc.resourceId)).toEqual(['i1']);
    expect(page.hasMore).toBe(true);
  });

  it('reports hasMore when a single table overflows the page (full re-sync)', async () => {
    // A tenant with more invoices than `take`: the truncation fills the whole
    // page with invoices, so even if the merged slice fits, the scan must not
    // stop (a false `hasMore` would silently leave 100s of documents unindexed).
    const manyInvoices = Array.from({ length: 6 }, (_, index) => ({
      id: `i${index}`,
      tenantId: 'tenant-a',
      amountCents: 10,
      currency: 'usd',
      status: ReadInvoiceStatus.Draft,
      description: null,
      updatedAt: new Date(`2026-01-0${index + 1}T00:00:00Z`),
    }));
    const built = createDataSource({ users, projects: [], invoices: manyInvoices });
    const repo = new PgSearchSourceRepository(built.dataSource);

    const page = await repo.listForTenant('tenant-a', 0, 4);

    expect(page.documents).toHaveLength(4);
    expect(page.hasMore).toBe(true);
  });

  it('never leaks documents of another tenant (tenant scoping)', async () => {
    const page = await repository.listForTenant('tenant-b', 0, 10);

    expect(page.documents).toEqual([]);
    expect(calls.users[0]?.where).toEqual({ tenantId: 'tenant-b' });
    expect(calls.projects[0]?.where).toEqual({ tenantId: 'tenant-b' });
    expect(calls.invoices[0]?.where).toEqual({ tenantId: 'tenant-b' });
  });

  it('scopes every find call by tenantId', async () => {
    await repository.listForTenant('tenant-a', 0, 10);

    expect(calls.users[0]?.where).toEqual({ tenantId: 'tenant-a' });
    expect(calls.projects[0]?.where).toEqual({ tenantId: 'tenant-a' });
    expect(calls.invoices[0]?.where).toEqual({ tenantId: 'tenant-a' });
    expect(calls.users[0]?.take).toBe(10);
  });

  it('maps the fields with the same profile as the enricher', async () => {
    const page = await repository.listForTenant('tenant-a', 0, 10);

    const project = page.documents.find(
      (doc) => doc.resourceType === SEARCH_RESOURCE_TYPES.PROJECT && doc.resourceId === 'p1',
    );
    expect(project?.fields).toMatchObject({ name: 'Acme', slug: 'acme' });

    const user = page.documents.find((doc) => doc.resourceType === SEARCH_RESOURCE_TYPES.USER);
    expect(user?.resourceId).toBe('u1');
    expect(user?.fields).toMatchObject({ displayName: 'Alice' });
  });
});