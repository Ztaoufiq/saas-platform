import type {
  InvoiceFailedPayload,
  InvoicePaidPayload,
  SubscriptionDeletedPayload,
  SubscriptionUpdatedPayload,
} from '@saas/shared';
import { InvoiceStatus } from '../../domain/invoice.entity';
import { SubscriptionStatus } from '../../domain/subscription.entity';
import { PaymentFailedError } from '../../errors/payment-failed.error';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../ports/domain-event-publisher';
import type { InvoiceRepository } from '../ports/invoice.repository';
import type { LoggerPort } from '../ports/logger.port';
import type { PaymentGateway } from '../ports/payment-gateway';
import type { SubscriptionRepository } from '../ports/subscription.repository';
import type { TransactionManager } from '../ports/transaction-manager';

export class HandleStripeWebhookUseCase {
  constructor(
    private readonly paymentGateway: PaymentGateway,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly subscriptionRepository: SubscriptionRepository,
    private readonly domainEventPublisher: DomainEventPublisher,
    private readonly logger: LoggerPort,
    private readonly transactionManager: TransactionManager,
  ) {}

  async execute(input: {
    payload: string | Buffer;
    signature: string;
  }): Promise<{ processed: boolean }> {
    let event;
    try {
      event = this.paymentGateway.verifyWebhook({
        payload: input.payload,
        signature: input.signature,
      });
    } catch {
      throw new PaymentFailedError('Signature de webhook invalide');
    }

    this.logger.log({
      message: 'Processing Stripe webhook event',
      eventType: event.type,
    });

    switch (event.type) {
      case 'invoice.payment_succeeded':
        await this.handleInvoicePaid(event.data.object);
        break;
      case 'invoice.payment_failed':
        await this.handleInvoiceFailed(event.data.object);
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdated(event.data.object);
        break;
      case 'customer.subscription.deleted':
        await this.handleSubscriptionDeleted(event.data.object);
        break;
      default:
        this.logger.log({
          message: 'Unhandled Stripe event type',
          eventType: event.type,
        });
    }

    return { processed: true };
  }

  private async handleInvoicePaid(data: Record<string, unknown>): Promise<void> {
    const stripeInvoiceId = data.id as string;

    const invoice = await this.invoiceRepository.findByStripeId({
      stripeInvoiceId,
    });
    if (!invoice) {
      this.logger.warn({
        message: 'Invoice not found for Stripe event',
        stripeInvoiceId,
      });
      return;
    }

    await this.transactionManager.runInTransaction(async () => {
      await this.invoiceRepository.updateStatus({
        tenantId: invoice.tenantId,
        id: invoice.id,
        status: InvoiceStatus.PAID,
        stripeInvoiceId,
        paidAt: new Date(),
      });

      const payload: InvoicePaidPayload = { invoiceId: invoice.id, stripeInvoiceId };

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.INVOICE_PAID,
        tenantId: invoice.tenantId,
        occurredAt: new Date().toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      });
    });
  }

  private async handleInvoiceFailed(data: Record<string, unknown>): Promise<void> {
    const stripeInvoiceId = data.id as string;

    const invoice = await this.invoiceRepository.findByStripeId({
      stripeInvoiceId,
    });
    if (!invoice) {
      this.logger.warn({
        message: 'Invoice not found for failed Stripe event',
        stripeInvoiceId,
      });
      return;
    }

    await this.transactionManager.runInTransaction(async () => {
      await this.invoiceRepository.updateStatus({
        tenantId: invoice.tenantId,
        id: invoice.id,
        status: InvoiceStatus.FAILED,
        stripeInvoiceId,
        paidAt: null,
      });

      const payload: InvoiceFailedPayload = { invoiceId: invoice.id, stripeInvoiceId };

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.INVOICE_FAILED,
        tenantId: invoice.tenantId,
        occurredAt: new Date().toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      });
    });
  }

  private async handleSubscriptionUpdated(
    data: Record<string, unknown>,
  ): Promise<void> {
    const stripeSubId = data.id as string;
    const status = data.status as string;

    const subscription = await this.subscriptionRepository.findByStripeId({
      stripeSubscriptionId: stripeSubId,
    });
    if (!subscription) {
      this.logger.warn({
        message: 'Subscription not found for Stripe event',
        stripeSubscriptionId: stripeSubId,
      });
      return;
    }

    const periodStart = data.current_period_start
      ? new Date((data.current_period_start as number) * 1000)
      : null;
    const periodEnd = data.current_period_end
      ? new Date((data.current_period_end as number) * 1000)
      : null;

    const statusMap: Record<string, SubscriptionStatus> = {
      active: SubscriptionStatus.ACTIVE,
      past_due: SubscriptionStatus.PAST_DUE,
      cancelled: SubscriptionStatus.CANCELLED,
      incomplete: SubscriptionStatus.INCOMPLETE,
    };

    const resolvedStatus = statusMap[status] ?? SubscriptionStatus.INCOMPLETE;

    await this.transactionManager.runInTransaction(async () => {
      await this.subscriptionRepository.updateStatus({
        tenantId: subscription.tenantId,
        id: subscription.id,
        status: resolvedStatus,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
      });

      const payload: SubscriptionUpdatedPayload = {
        subscriptionId: subscription.id,
        status: resolvedStatus,
      };

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.SUBSCRIPTION_UPDATED,
        tenantId: subscription.tenantId,
        occurredAt: new Date().toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      });
    });
  }

  private async handleSubscriptionDeleted(
    data: Record<string, unknown>,
  ): Promise<void> {
    const stripeSubId = data.id as string;

    const subscription = await this.subscriptionRepository.findByStripeId({
      stripeSubscriptionId: stripeSubId,
    });
    if (!subscription) {
      this.logger.warn({
        message: 'Subscription not found for deleted Stripe event',
        stripeSubscriptionId: stripeSubId,
      });
      return;
    }

    await this.transactionManager.runInTransaction(async () => {
      await this.subscriptionRepository.updateStatus({
        tenantId: subscription.tenantId,
        id: subscription.id,
        status: SubscriptionStatus.CANCELLED,
        currentPeriodStart: null,
        currentPeriodEnd: null,
      });

      const payload: SubscriptionDeletedPayload = {
        subscriptionId: subscription.id,
      };

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.SUBSCRIPTION_DELETED,
        tenantId: subscription.tenantId,
        occurredAt: new Date().toISOString(),
        payload: payload as unknown as Record<string, unknown>,
      });
    });
  }
}
