import type { Invoice } from '../../domain/invoice.entity';
import type { InvoiceRepository } from '../ports/invoice.repository';

export class ListInvoicesUseCase {
  constructor(private readonly invoiceRepository: InvoiceRepository) {}

  async execute(input: { tenantId: string }): Promise<Invoice[]> {
    return this.invoiceRepository.list({ tenantId: input.tenantId });
  }
}
