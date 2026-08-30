import type { Invoice } from '../../domain/invoice.entity';
import type { InvoiceRepository } from '../ports/invoice.repository';
import { MAX_LIMIT, type CursorPage, type CursorParams } from '../ports/pagination';

export class ListInvoicesUseCase {
  constructor(private readonly invoiceRepository: InvoiceRepository) {}

  async execute(params: CursorParams): Promise<CursorPage<Invoice>> {
    const limit = Math.min(Math.max(params.limit, 1), MAX_LIMIT);
    return this.invoiceRepository.list({ ...params, limit });
  }
}
