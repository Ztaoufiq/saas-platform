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

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns all invoices for a tenant', async () => {
    const invoices = [
      Invoice.create({ id: 'inv-1', tenantId: 'tenant-1', amountCents: 1000 }),
      Invoice.create({ id: 'inv-2', tenantId: 'tenant-1', amountCents: 2000 }),
    ];
    (invoiceRepository.list as jest.Mock).mockResolvedValue(invoices);

    const result = await useCase.execute({ tenantId: 'tenant-1' });

    expect(result).toHaveLength(2);
    expect(invoiceRepository.list).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
    });
  });

  it('returns empty array when no invoices exist', async () => {
    (invoiceRepository.list as jest.Mock).mockResolvedValue([]);

    const result = await useCase.execute({ tenantId: 'tenant-1' });

    expect(result).toHaveLength(0);
  });
});
