export interface CreateStripeInvoiceParams {
  tenantId: string;
  amountCents: number;
  currency: string;
  description: string | null;
  customerEmail: string | null;
}

export interface StripeInvoiceResult {
  stripeInvoiceId: string;
  status: string;
  amountCents: number;
  currency: string;
}

export interface VerifyStripeWebhookParams {
  payload: string | Buffer;
  signature: string;
}

export interface StripeWebhookEvent {
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

export interface PaymentGateway {
  createInvoice(params: CreateStripeInvoiceParams): Promise<StripeInvoiceResult>;
  verifyWebhook(params: VerifyStripeWebhookParams): StripeWebhookEvent;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');
