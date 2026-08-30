import { Invoice } from '../../../core/domain/invoice.entity';
import { InvoiceRepository } from '../../../core/application/ports/invoice.repository';
import { ListInvoicesUseCase } from './list-invoices.use-case';

describe('ListInvoicesUseCase', () => {
  const invoiceRepository: InvoiceRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    updateStatus: jest.fn(),
  };

  const useCase = new ListInvoicesUseCase(invoiceRepository);

  const invoices = [
    Invoice.create({ id: 'inv-1', tenantId: 'tenant-1', amountCents: 1000 }),
    Invoice.create({ id: 'inv-2', tenantId: 'tenant-1', amountCents: 2000 }),
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns a paginated page of invoices for a tenant', async () => {
    (invoiceRepository.list as jest.Mock).mockResolvedValue({
      items: invoices,
      nextCursor: null,
    });

    const result = await useCase.execute({ tenantId: 'tenant-1', limit: 20 });

    expect(result).toEqual({ items: invoices, nextCursor: null });
    expect(invoiceRepository.list).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      limit: 20,
    });
  });

  it('bounds the limit between 1 and 100', async () => {
    (invoiceRepository.list as jest.Mock).mockResolvedValue({
      items: [],
      nextCursor: null,
    });

    await useCase.execute({ tenantId: 'tenant-1', limit: 250 });
    expect(invoiceRepository.list).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      limit: 100,
    });

    await useCase.execute({ tenantId: 'tenant-1', limit: 0 });
    expect(invoiceRepository.list).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      limit: 1,
    });
  });

  it('returns an empty page when no invoices exist', async () => {
    (invoiceRepository.list as jest.Mock).mockResolvedValue({
      items: [],
      nextCursor: null,
    });

    const result = await useCase.execute({ tenantId: 'tenant-1', limit: 20 });

    expect(result).toEqual({ items: [], nextCursor: null });
  });
});
