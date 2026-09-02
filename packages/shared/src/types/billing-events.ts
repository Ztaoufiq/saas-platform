import type {
  InvoiceId,
  SubscriptionId,
  SubscriptionStatus,
} from './billing.js';
import type { TenantId } from './index.js';

export const BILLING_EVENT_TYPES = {
  INVOICE_CREATED: 'invoice.created',
  INVOICE_PAID: 'invoice.paid',
  INVOICE_FAILED: 'invoice.failed',
  SUBSCRIPTION_CREATED: 'subscription.created',
  SUBSCRIPTION_UPDATED: 'subscription.updated',
  SUBSCRIPTION_DELETED: 'subscription.deleted',
} as const;

export type BillingEventType =
  (typeof BILLING_EVENT_TYPES)[keyof typeof BILLING_EVENT_TYPES];

export interface InvoiceCreatedPayload {
  invoiceId: InvoiceId;
  amountCents: number;
  currency: string;
}

export interface InvoicePaidPayload {
  invoiceId: InvoiceId;
  stripeInvoiceId: string;
}

export interface InvoiceFailedPayload {
  invoiceId: InvoiceId;
  stripeInvoiceId: string;
}

export interface SubscriptionCreatedPayload {
  subscriptionId: SubscriptionId;
  planId: string;
  status: SubscriptionStatus;
}

export interface SubscriptionUpdatedPayload {
  subscriptionId: SubscriptionId;
  status: SubscriptionStatus;
}

export interface SubscriptionDeletedPayload {
  subscriptionId: SubscriptionId;
}

export interface BillingEvent<
  T extends BillingEventType = BillingEventType,
  P extends Record<string, unknown> = Record<string, unknown>,
> {
  type: T;
  tenantId: TenantId;
  occurredAt: string;
  payload: P;
  correlationId?: string;
}
