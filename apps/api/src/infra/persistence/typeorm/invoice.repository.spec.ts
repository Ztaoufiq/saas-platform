import type { Repository } from 'typeorm';
import { ConflictError } from '../../../core/errors/domain-error';
import { InvoiceNotFoundError } from '../../../core/errors/invoice-not-found.error';
import { Invoice, InvoiceStatus } from '../../../core/domain/invoice.entity';
import { InvoiceEntity, InvoiceStatusColumn } from './invoice.entity';
import { TransactionContextStorage } from './transaction-context';
import { TypeOrmInvoiceRepository } from './invoice.repository';

const baseRow = (overrides: Partial<InvoiceEntity> = {}): InvoiceEntity =>
  ({
    id: 'inv-1',
    tenantId: 'tenant-a',
    stripeInvoiceId: null,
    amountCents: 2999,
    currency: 'usd',
    status: InvoiceStatusColumn.DRAFT,
    description: null,
    customerEmail: null,
    paidAt: null,
    version: 1,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as InvoiceEntity;

const newInvoice = (version: number): Invoice =>
  Invoice.create({
    id: 'inv-1',
    tenantId: 'tenant-a',
    amountCents: 2999,
    version,
  });

describe('TypeOrmInvoiceRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    find: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmInvoiceRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      find: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmInvoiceRepository(
      repoMock as unknown as Repository<InvoiceEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  it('inserts when version is 0 and returns the persisted domain entity', async () => {
    repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'inv-1' }] });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));

    const result = await repository.save(newInvoice(0));

    expect(repoMock.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-a', version: 1 }),
    );
    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'inv-1', tenantId: 'tenant-a' },
    });
    expect(result).toBeInstanceOf(Invoice);
    expect(result.version).toBe(1);
  });

  it('updates with a tenant-scoped, version-scoped criteria and sets version+1', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

    const invoice = newInvoice(1);
    invoice.markPaid('in_stripe_1');
    const result = await repository.save(invoice);

    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'inv-1', tenantId: 'tenant-a', version: 1 },
      expect.objectContaining({
        status: InvoiceStatusColumn.PAID,
        stripeInvoiceId: 'in_stripe_1',
        version: 2,
      }),
    );
    expect(result.version).toBe(2);
  });

  it('rejects with ConflictError on an optimistic lock mismatch', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });

    await expect(repository.save(newInvoice(1))).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(repository.save(newInvoice(1))).rejects.toMatchObject({
      code: 'INVOICE.CONFLICT',
    });
  });

  it('throws InvoiceNotFoundError when the reloaded row is missing', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(null);

    await expect(repository.save(newInvoice(1))).rejects.toBeInstanceOf(
      InvoiceNotFoundError,
    );
  });

  it('inter-tenant isolation: update is scoped to tenantId', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });
    const invoice = Invoice.create({
      id: 'inv-1',
      tenantId: 'tenant-b',
      amountCents: 2999,
      version: 1,
    });

    await expect(repository.save(invoice)).rejects.toBeInstanceOf(ConflictError);
    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'inv-1', tenantId: 'tenant-b', version: 1 },
      expect.any(Object),
    );
  });

  it('findById is tenant scoped', async () => {
    repoMock.findOne.mockResolvedValue(null);

    await repository.findById({ tenantId: 'tenant-a', id: 'inv-1' });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'inv-1', tenantId: 'tenant-a' },
    });
  });

  it('findByStripeId is not tenant scoped (webhook contract)', async () => {
    repoMock.findOne.mockResolvedValue(baseRow());

    const result = await repository.findByStripeId({
      stripeInvoiceId: 'in_stripe_1',
    });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { stripeInvoiceId: 'in_stripe_1' },
    });
    expect(result).toBeInstanceOf(Invoice);
    expect(result?.status).toBe(InvoiceStatus.DRAFT);
  });
});
