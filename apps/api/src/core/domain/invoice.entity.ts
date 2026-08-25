import { TenantId } from './tenant.entity';

export type InvoiceId = string;

export enum InvoiceStatus {
  DRAFT = 'draft',
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export class Invoice {
  private constructor(
    public readonly id: InvoiceId,
    public readonly tenantId: TenantId,
    public readonly stripeInvoiceId: string | null,
    public readonly amountCents: number,
    public readonly currency: string,
    public readonly status: InvoiceStatus,
    public readonly description: string | null,
    public readonly customerEmail: string | null,
    public readonly paidAt: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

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
  }): Invoice {
    const now = new Date();
    return new Invoice(
      props.id,
      props.tenantId,
      props.stripeInvoiceId ?? null,
      props.amountCents,
      props.currency ?? 'usd',
      props.status ?? InvoiceStatus.DRAFT,
      props.description ?? null,
      props.customerEmail ?? null,
      props.paidAt ?? null,
      props.createdAt ?? now,
      props.updatedAt ?? now,
    );
  }
}
