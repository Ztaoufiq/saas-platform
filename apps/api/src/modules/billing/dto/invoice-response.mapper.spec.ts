import { Invoice, InvoiceStatus } from '../../../core/domain/invoice.entity';
import { toInvoiceResponseDto } from './invoice-response.mapper';

describe('InvoiceResponseMapper', () => {
  it('maps invoice to DTO without internal fields', () => {
    const invoice = Invoice.register({
      id: 'inv-1',
      tenantId: 'tenant-1',
      stripeInvoiceId: 'stripe_inv_1',
      amountCents: 1000,
      currency: 'usd',
      status: InvoiceStatus.PAID,
      description: 'test',
      customerEmail: 'test@example.com',
      paidAt: new Date('2026-01-02T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      version: 5,
    });
    invoice.pullDomainEvents();

    const dto = toInvoiceResponseDto(invoice);
    const keys = Object.keys(dto as object);
    expect(keys).not.toContain('version');
    expect(keys).not.toContain('domainEvents');
    expect(dto).toEqual({
      id: 'inv-1',
      tenantId: 'tenant-1',
      stripeInvoiceId: 'stripe_inv_1',
      amountCents: 1000,
      currency: 'usd',
      status: InvoiceStatus.PAID,
      description: 'test',
      customerEmail: 'test@example.com',
      paidAt: '2026-01-02T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
  });

  it('converts null dates to null', () => {
    const invoice = Invoice.create({
      id: 'inv-2',
      tenantId: 'tenant-1',
      amountCents: 500,
      paidAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const dto = toInvoiceResponseDto(invoice);
    expect(dto.paidAt).toBeNull();
  });
});
