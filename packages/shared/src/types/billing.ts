import type { TenantId } from './index.js';

export type InvoiceId = string;
export type SubscriptionId = string;

export enum InvoiceStatus {
  DRAFT = 'draft',
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export enum SubscriptionStatus {
  ACTIVE = 'active',
  PAST_DUE = 'past_due',
  CANCELLED = 'cancelled',
  INCOMPLETE = 'incomplete',
}

export interface InvoiceContract {
  id: InvoiceId;
  tenantId: TenantId;
  stripeInvoiceId: string | null;
  amountCents: number;
  currency: string;
  status: InvoiceStatus;
  description: string | null;
  customerEmail: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionContract {
  id: SubscriptionId;
  tenantId: TenantId;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
  planId: string;
  status: SubscriptionStatus;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}
