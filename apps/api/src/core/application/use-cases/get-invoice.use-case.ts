import type { Invoice } from '../../domain/invoice.entity';
import { InvoiceNotFoundError } from '../../errors/invoice-not-found.error';
import type { InvoiceRepository } from '../ports/invoice.repository';

export class GetInvoiceUseCase {
  constructor(private readonly invoiceRepository: InvoiceRepository) {}

  async execute(input: {
    tenantId: string;
    id: string;
  }): Promise<Invoice> {
    const invoice = await this.invoiceRepository.findById({
      tenantId: input.tenantId,
      id: input.id,
    });
    if (!invoice) {
      throw new InvoiceNotFoundError(input.id);
    }
    return invoice;
  }
}
