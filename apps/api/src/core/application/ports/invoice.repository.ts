import { Invoice } from '../../domain/invoice.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindInvoiceParams {
  tenantId: string;
  id: string;
}

export interface FindInvoiceByStripeIdParams {
  stripeInvoiceId: string;
}

export interface InvoiceRepository {
  findById(params: FindInvoiceParams): Promise<Invoice | null>;
  findByStripeId(params: FindInvoiceByStripeIdParams): Promise<Invoice | null>;
  list(params: CursorParams): Promise<CursorPage<Invoice>>;
  save(invoice: Invoice): Promise<Invoice>;
}

export const INVOICE_REPOSITORY = Symbol('INVOICE_REPOSITORY');
