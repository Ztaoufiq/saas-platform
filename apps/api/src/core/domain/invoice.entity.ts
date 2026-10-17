import { InvoiceStatus, type InvoiceId } from '@saas/shared';
import { randomUUID } from 'node:crypto';
import { DomainError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { DOMAIN_EVENT_TYPES } from './domain-event';
import { TenantId } from './tenant.entity';

// Re-exported so existing consumers (ports, use cases) keep importing these
// names from the domain layer without code changes. The single source of
// truth for value types is `@saas/shared`.
export type { InvoiceId };
export { InvoiceStatus };

export class Invoice extends AggregateRoot {
  private constructor(
    public readonly id: InvoiceId,
    public readonly tenantId: TenantId,
    public stripeInvoiceId: string | null,
    public readonly amountCents: number,
    public readonly currency: string,
    public status: InvoiceStatus,
    public readonly description: string | null,
    public readonly customerEmail: string | null,
    public paidAt: Date | null,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id: InvoiceId;
    tenantId: TenantId;
    stripeInvoiceId?: string | null;
    amountCents: number;
    currency?: string;
    status?: InvoiceStatus;
    description?: string | null;
    customerEmail?: string | null;
    paidAt?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Invoice {
    const createdAt = props.createdAt ?? new Date();
    return new Invoice(
      props.id,
      props.tenantId,
      props.stripeInvoiceId ?? null,
      props.amountCents,
      props.currency?.trim().toLowerCase() || 'usd',
      props.status ?? InvoiceStatus.DRAFT,
      props.description ?? null,
      props.customerEmail ?? null,
      props.paidAt ?? null,
      createdAt,
      props.updatedAt ?? createdAt,
      props.version ?? 0,
    );
  }

  static register(props: {
    id?: InvoiceId;
    tenantId: TenantId;
    stripeInvoiceId?: string | null;
    amountCents: number;
    currency?: string;
    status?: InvoiceStatus;
    description?: string | null;
    customerEmail?: string | null;
    paidAt?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Invoice {
    if (!Number.isInteger(props.amountCents) || props.amountCents <= 0) {
      throw new DomainError(
        'amountCents must be a positive integer',
        'INVOICE.INVALID',
      );
    }

    const invoice = Invoice.create({ ...props, id: props.id ?? randomUUID() });
    invoice.record({
      type: DOMAIN_EVENT_TYPES.INVOICE_CREATED,
      tenantId: invoice.tenantId,
      occurredAt: new Date().toISOString(),
      payload: {
        invoiceId: invoice.id,
        amountCents: invoice.amountCents,
        currency: invoice.currency,
      },
    });
    return invoice;
  }

  /**
   * Idempotent transition: replaying an already-paid Stripe webhook is a no-op
   * and records no event. `stripeInvoiceId` is required (not optional as the
   * plan sketched) because the shared `InvoicePaidPayload` demands a non-null
   * string.
   */
  markPaid(stripeInvoiceId: string, now: Date = new Date()): void {
    if (this.status === InvoiceStatus.PAID) {
      return;
    }
    this.status = InvoiceStatus.PAID;
    this.stripeInvoiceId = stripeInvoiceId;
    this.paidAt = now;
    this.updatedAt = now;
    this.record({
      type: DOMAIN_EVENT_TYPES.INVOICE_PAID,
      tenantId: this.tenantId,
      occurredAt: now.toISOString(),
      payload: { invoiceId: this.id, stripeInvoiceId },
    });
  }

  /**
   * Idempotent transition: replaying an already-failed Stripe webhook is a
   * no-op and records no event.
   */
  markFailed(stripeInvoiceId: string, now: Date = new Date()): void {
    if (this.status === InvoiceStatus.FAILED) {
      return;
    }
    this.status = InvoiceStatus.FAILED;
    this.stripeInvoiceId = stripeInvoiceId;
    this.paidAt = null;
    this.updatedAt = now;
    this.record({
      type: DOMAIN_EVENT_TYPES.INVOICE_FAILED,
      tenantId: this.tenantId,
      occurredAt: now.toISOString(),
      payload: { invoiceId: this.id, stripeInvoiceId },
    });
  }

  /**
   * Cancellation emits no event: the billing event catalogue has no
   * `invoice.cancelled`.
   */
  cancel(now: Date = new Date()): void {
    if (this.status === InvoiceStatus.CANCELLED) {
      return;
    }
    this.status = InvoiceStatus.CANCELLED;
    this.updatedAt = now;
  }
}
