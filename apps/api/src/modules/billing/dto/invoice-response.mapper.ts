import type { Invoice } from '../../../core/domain/invoice.entity';
import { InvoiceResponseDto } from './invoice-response.dto';

export function toInvoiceResponseDto(invoice: Invoice): InvoiceResponseDto {
  return {
    id: invoice.id,
    tenantId: invoice.tenantId,
    stripeInvoiceId: invoice.stripeInvoiceId,
    amountCents: invoice.amountCents,
    currency: invoice.currency,
    status: invoice.status,
    description: invoice.description,
    customerEmail: invoice.customerEmail,
    paidAt: invoice.paidAt ? invoice.paidAt.toISOString() : null,
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
  };
}
