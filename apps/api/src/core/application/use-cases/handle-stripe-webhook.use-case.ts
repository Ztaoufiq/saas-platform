import { mapStripeSubscriptionStatus } from '../../domain/subscription-status.mapper';
import { SubscriptionStatus } from '../../domain/subscription.entity';
import { PaymentFailedError } from '../../errors/payment-failed.error';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';
import type { InvoiceRepository } from '../ports/invoice.repository';
import type { LoggerPort } from '../ports/logger.port';
import type { PaymentGateway } from '../ports/payment-gateway';
import type { SubscriptionRepository } from '../ports/subscription.repository';
import type { TransactionManager } from '../ports/transaction-manager';
import { publishRecordedEvents } from '../domain-events/publish-recorded-events';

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

  private async handleInvoicePaid(
    data: Record<string, unknown>,
  ): Promise<void> {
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
      invoice.markPaid(stripeInvoiceId);
      await this.invoiceRepository.save(invoice);
      await publishRecordedEvents(invoice, this.domainEventPublisher);
    });
  }

  private async handleInvoiceFailed(
    data: Record<string, unknown>,
  ): Promise<void> {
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
      invoice.markFailed(stripeInvoiceId);
      await this.invoiceRepository.save(invoice);
      await publishRecordedEvents(invoice, this.domainEventPublisher);
    });
  }

  private async handleSubscriptionUpdated(
    data: Record<string, unknown>,
  ): Promise<void> {
    const stripeSubscriptionId = data.id as string;

    const subscription = await this.subscriptionRepository.findByStripeId({
      stripeSubscriptionId,
    });
    if (!subscription) {
      this.logger.warn({
        message: 'Subscription not found for updated Stripe event',
        stripeSubscriptionId,
      });
      return;
    }

    const start = this.toDate(data.current_period_start);
    const end = this.toDate(data.current_period_end);
    const status = mapStripeSubscriptionStatus(data.status as string);

    await this.transactionManager.runInTransaction(async () => {
      // CANCELLED status (from updated or deleted events) emits subscription.deleted
      switch (status) {
        case SubscriptionStatus.ACTIVE:
          subscription.activate(start, end);
          break;
        case SubscriptionStatus.PAST_DUE:
          subscription.markPastDue(start, end);
          break;
        case SubscriptionStatus.CANCELLED:
          subscription.cancel();
          break;
        case SubscriptionStatus.INCOMPLETE:
          subscription.markIncomplete(start, end);
          break;
      }

      await this.subscriptionRepository.save(subscription);
      await publishRecordedEvents(subscription, this.domainEventPublisher);
    });
  }

  private async handleSubscriptionDeleted(
    data: Record<string, unknown>,
  ): Promise<void> {
    const stripeSubscriptionId = data.id as string;

    const subscription = await this.subscriptionRepository.findByStripeId({
      stripeSubscriptionId,
    });
    if (!subscription) {
      this.logger.warn({
        message: 'Subscription not found for deleted Stripe event',
        stripeSubscriptionId,
      });
      return;
    }

    await this.transactionManager.runInTransaction(async () => {
      subscription.cancel();
      await this.subscriptionRepository.save(subscription);
      await publishRecordedEvents(subscription, this.domainEventPublisher);
    });
  }

  private toDate(value: unknown): Date | null {
    if (value === null || value === undefined) {
      return null;
    }
    const seconds = Number(value);
    return Number.isFinite(seconds) ? new Date(seconds * 1000) : null;
  }
}
