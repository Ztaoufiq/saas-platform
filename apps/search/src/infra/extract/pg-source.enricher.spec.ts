import type { DataSource, ObjectLiteral } from 'typeorm';
import { SEARCH_RESOURCE_TYPES } from '../../core/domain/search-document.entity';
import { SearchIndexError } from '../../core/errors/search-index.error';
import { PgSourceEnricher } from './pg-source.enricher';

const tenantId = 'tenant-1';

const makeDataSource = (
  rows: Record<string, { findOne: () => ObjectLiteral | null }>,
): DataSource =>
  ({
    getRepository: (entity: { name: string }) =>
      rows[entity.name] ??
      { findOne: jest.fn().mockResolvedValue(null) },
  }) as unknown as DataSource;

const userRow = {
  findOne: jest.fn().mockResolvedValue({
    id: 'user-1',
    tenantId,
    displayName: 'John Doe',
    role: 'owner',
    createdAt: new Date('2026-09-01T10:00:00.000Z'),
  }),
};

const projectRow = {
  findOne: jest.fn().mockResolvedValue({
    id: 'project-42',
    tenantId,
    name: 'Acme',
    slug: 'acme',
    description: 'Main project',
    updatedAt: new Date('2026-09-02T10:00:00.000Z'),
  }),
};

const invoiceRow = {
  findOne: jest.fn().mockResolvedValue({
    id: 'inv-1',
    tenantId,
    amountCents: 2999,
    currency: 'usd',
    status: 'paid',
    description: 'Monthly',
    updatedAt: new Date('2026-09-03T10:00:00.000Z'),
  }),
};

describe('PgSourceEnricher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('enriches a user.registered event from the source of truth', async () => {
    const enricher = new PgSourceEnricher(
      makeDataSource({ ReadUserEntity: userRow }),
    );

    const doc = await enricher.enrich({
      type: 'user.registered',
      tenantId,
      occurredAt: '2026-09-01T10:00:00.000Z',
      payload: { userId: 'user-1' },
    });

    expect(doc.resourceType).toBe(SEARCH_RESOURCE_TYPES.USER);
    expect(doc.resourceId).toBe('user-1');
    expect(doc.fields).toEqual({ displayName: 'John Doe', role: 'owner' });
    expect(userRow.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1', tenantId },
    });
  });

  it('filters all reads by tenantId (multi-tenant isolation)', async () => {
    const enricher = new PgSourceEnricher(
      makeDataSource({ ReadProjectEntity: projectRow }),
    );

    await enricher.enrich({
      type: 'project.created',
      tenantId: 'tenant-other',
      occurredAt: '2026-09-02T10:00:00.000Z',
      payload: { projectId: 'project-42' },
    });

    expect(projectRow.findOne).toHaveBeenCalledWith({
      where: { id: 'project-42', tenantId: 'tenant-other' },
    });
  });

  it('enriches a project.created event (nullable description)', async () => {
    const enricher = new PgSourceEnricher(
      makeDataSource({ ReadProjectEntity: projectRow }),
    );

    const doc = await enricher.enrich({
      type: 'project.created',
      tenantId,
      occurredAt: '2026-09-02T10:00:00.000Z',
      payload: { projectId: 'project-42' },
    });

    expect(doc.resourceType).toBe(SEARCH_RESOURCE_TYPES.PROJECT);
    expect(doc.resourceId).toBe('project-42');
    expect(doc.fields).toEqual({
      name: 'Acme',
      slug: 'acme',
      description: 'Main project',
    });
  });

  it('enriches invoice events for every supported invoice type', async () => {
    const enricher = new PgSourceEnricher(
      makeDataSource({ ReadInvoiceEntity: invoiceRow }),
    );

    for (const type of ['invoice.created', 'invoice.paid', 'invoice.failed']) {
      const doc = await enricher.enrich({
        type,
        tenantId,
        occurredAt: '2026-09-03T10:00:00.000Z',
        payload: { invoiceId: 'inv-1' },
      });
      expect(doc.resourceType).toBe(SEARCH_RESOURCE_TYPES.INVOICE);
      expect(doc.fields).toEqual({
        status: 'paid',
        amountCents: 2999,
        currency: 'usd',
        description: 'Monthly',
      });
    }
  });

  it('rejects an event whose resource id is missing from the payload', async () => {
    const enricher = new PgSourceEnricher(makeDataSource({}));

    await expect(
      enricher.enrich({
        type: 'project.created',
        tenantId,
        occurredAt: '2026-09-02T10:00:00.000Z',
        payload: { name: 'Acme' },
      }),
    ).rejects.toThrow(SearchIndexError);
  });

  it('throws a SearchIndexError when the source row is missing', async () => {
    const enricher = new PgSourceEnricher(
      makeDataSource({ ReadUserEntity: { findOne: jest.fn().mockResolvedValue(null) } }),
    );

    await expect(
      enricher.enrich({
        type: 'user.registered',
        tenantId,
        occurredAt: '2026-09-01T10:00:00.000Z',
        payload: { userId: 'ghost' },
      }),
    ).rejects.toThrow(/not found/);
  });

  it('throws on unsupported event types', async () => {
    const enricher = new PgSourceEnricher(makeDataSource({}));

    await expect(
      enricher.enrich({
        type: 'subscription.created',
        tenantId,
        occurredAt: '2026-09-01T10:00:00.000Z',
        payload: { subscriptionId: 'sub-1' },
      }),
    ).rejects.toThrow(/Unsupported event type/);
  });
});