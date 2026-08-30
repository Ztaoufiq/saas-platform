import { Invoice } from '../../domain/invoice.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindInvoiceParams {
  tenantId: string;
  id: string;
}

export interface CreateInvoiceParams {
  tenantId: string;
  amountCents: number;
  currency: string;
  description: string | null;
  customerEmail: string | null;
}

export interface UpdateInvoiceStatusParams {
  tenantId: string;
  id: string;
  status: import('../../domain/invoice.entity').InvoiceStatus;
  stripeInvoiceId: string | null;
  paidAt: Date | null;
}

export interface FindInvoiceByStripeIdParams {
  stripeInvoiceId: string;
}

export interface InvoiceRepository {
  findById(params: FindInvoiceParams): Promise<Invoice | null>;
  findByStripeId(params: FindInvoiceByStripeIdParams): Promise<Invoice | null>;
  list(params: CursorParams): Promise<CursorPage<Invoice>>;
  create(params: CreateInvoiceParams): Promise<Invoice>;
  updateStatus(params: UpdateInvoiceStatusParams): Promise<Invoice>;
}

export const INVOICE_REPOSITORY = Symbol('INVOICE_REPOSITORY');
