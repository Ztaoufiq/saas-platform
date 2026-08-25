import { Invoice } from '../../../core/domain/invoice.entity';
import { InvoiceNotFoundError } from '../../../core/errors/invoice-not-found.error';
import { InvoiceRepository } from '../../../core/application/ports/invoice.repository';
import { GetInvoiceUseCase } from './get-invoice.use-case';

describe('GetInvoiceUseCase', () => {
  const invoiceRepository: InvoiceRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    updateStatus: jest.fn(),
  };

  const useCase = new GetInvoiceUseCase(invoiceRepository);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the invoice when found', async () => {
    const invoice = Invoice.create({
      id: 'inv-1',
      tenantId: 'tenant-1',
      amountCents: 2999,
    });
    (invoiceRepository.findById as jest.Mock).mockResolvedValue(invoice);

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      id: 'inv-1',
    });

    expect(result.id).toBe('inv-1');
    expect(invoiceRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      id: 'inv-1',
    });
  });

  it('throws InvoiceNotFoundError when not found', async () => {
    (invoiceRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({ tenantId: 'tenant-1', id: 'inv-unknown' }),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
  });
});
