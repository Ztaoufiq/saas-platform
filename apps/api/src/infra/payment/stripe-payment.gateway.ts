import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Stripe from 'stripe';
import {
  CreateStripeInvoiceParams,
  PaymentGateway,
  StripeInvoiceResult,
  StripeWebhookEvent,
  VerifyStripeWebhookParams,
} from '../../core/application/ports/payment-gateway';

export const STRIPE_CLIENT = 'STRIPE_CLIENT';

@Injectable()
export class StripePaymentGateway implements PaymentGateway {
  private readonly logger = new Logger(StripePaymentGateway.name);

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe | null,
    private readonly config: ConfigService,
  ) {}

  async createInvoice(
    params: CreateStripeInvoiceParams,
  ): Promise<StripeInvoiceResult> {
    if (!this.stripe) {
      throw new Error(
        'Stripe not configured (STRIPE_SECRET_KEY missing)',
      );
    }

    const amount = params.amountCents;
    this.logger.log({
      message: 'Creating Stripe invoice',
      tenantId: params.tenantId,
      amountCents: amount,
      currency: params.currency,
    });

    // In production, this would call Stripe API to create an invoice
    // For now, return a mock result that follows the port contract
    return {
      stripeInvoiceId: `inv_mock_${Date.now()}`,
      status: 'pending',
      amountCents: amount,
      currency: params.currency,
    };
  }

  verifyWebhook(params: VerifyStripeWebhookParams): StripeWebhookEvent {
    if (!this.stripe) {
      throw new Error(
        'Stripe not configured (STRIPE_SECRET_KEY missing)',
      );
    }

    const webhookSecret = this.config.get<string>(
      'stripe.webhookSecret',
      '',
    );

    if (!webhookSecret) {
      throw new Error(
        'Stripe webhook secret not configured (STRIPE_WEBHOOK_SECRET)',
      );
    }

    try {
      const event = this.stripe.webhooks.constructEvent(
        params.payload,
        params.signature,
        webhookSecret,
      );
      return event as unknown as StripeWebhookEvent;
    } catch (error) {
      this.logger.error({
        message: 'Stripe webhook signature verification failed',
        err: error as Error,
      });
      throw error;
    }
  }
}
