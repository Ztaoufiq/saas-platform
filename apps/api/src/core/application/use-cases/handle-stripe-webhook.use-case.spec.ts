import {
  Invoice,
  InvoiceStatus,
} from '../../../core/domain/invoice.entity';
import {
  Subscription,
  SubscriptionStatus,
} from '../../../core/domain/subscription.entity';
import { PaymentFailedError } from '../../../core/errors/payment-failed.error';
import { DomainEventPublisher } from '../../../core/application/ports/domain-event-publisher';
import { InvoiceRepository } from '../../../core/application/ports/invoice.repository';
import { LoggerPort } from '../../../core/application/ports/logger.port';
import { PaymentGateway } from '../../../core/application/ports/payment-gateway';
import { SubscriptionRepository } from '../../../core/application/ports/subscription.repository';
import type { TransactionManager } from '../../../core/application/ports/transaction-manager';
import { HandleStripeWebhookUseCase } from './handle-stripe-webhook.use-case';

describe('HandleStripeWebhookUseCase', () => {
  const paymentGateway: PaymentGateway = {
    createInvoice: jest.fn(),
    verifyWebhook: jest.fn(),
  };

  const invoiceRepository: InvoiceRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
  };

  const subscriptionRepository: SubscriptionRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
  };

  const domainEventPublisher: DomainEventPublisher = {
    publish: jest.fn(),
  };

  const logger: LoggerPort = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  const transactionManager: TransactionManager = {
    runInTransaction: jest.fn((fn) => fn({})),
  };

  const useCase = new HandleStripeWebhookUseCase(
    paymentGateway,
    invoiceRepository,
    subscriptionRepository,
    domainEventPublisher,
    logger,
    transactionManager,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (invoiceRepository.save as jest.Mock).mockImplementation(async (e) => e);
    (subscriptionRepository.save as jest.Mock).mockImplementation(
      async (e) => e,
    );
  });

  it('throws PaymentFailedError on invalid signature', async () => {
    (paymentGateway.verifyWebhook as jest.Mock).mockImplementation(() => {
      throw new Error('Invalid signature');
    });

    await expect(
      useCase.execute({ payload: 'body', signature: 'bad' }),
    ).rejects.toBeInstanceOf(PaymentFailedError);
  });

  it('marks the invoice paid and publishes invoice.paid', async () => {
    const invoice = Invoice.create({
      id: 'inv-1',
      tenantId: 'tenant-1',
      amountCents: 2999,
      stripeInvoiceId: 'inv_stripe_123',
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'invoice.payment_succeeded',
      data: { object: { id: 'inv_stripe_123' } },
    });
    (invoiceRepository.findByStripeId as jest.Mock).mockResolvedValue(invoice);

    const result = await useCase.execute({ payload: 'body', signature: 'sig' });

    expect(result.processed).toBe(true);
    expect(invoiceRepository.save).toHaveBeenCalledWith(invoice);
    expect(invoice.status).toBe(InvoiceStatus.PAID);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.paid',
        tenantId: 'tenant-1',
        payload: { invoiceId: 'inv-1', stripeInvoiceId: 'inv_stripe_123' },
      }),
    );
  });

  it('is idempotent: replaying payment_succeeded on a paid invoice saves but emits nothing', async () => {
    const alreadyPaid = Invoice.create({
      id: 'inv-1',
      tenantId: 'tenant-1',
      amountCents: 2999,
      status: InvoiceStatus.PAID,
      stripeInvoiceId: 'inv_stripe_123',
      paidAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'invoice.payment_succeeded',
      data: { object: { id: 'inv_stripe_123' } },
    });
    (invoiceRepository.findByStripeId as jest.Mock).mockResolvedValue(
      alreadyPaid,
    );

    const result = await useCase.execute({ payload: 'body', signature: 'sig' });

    expect(result.processed).toBe(true);
    expect(invoiceRepository.save).toHaveBeenCalledWith(alreadyPaid);
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });

  it('marks the invoice failed and publishes invoice.failed', async () => {
    const invoice = Invoice.create({
      id: 'inv-2',
      tenantId: 'tenant-1',
      amountCents: 1000,
      stripeInvoiceId: 'inv_stripe_456',
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'invoice.payment_failed',
      data: { object: { id: 'inv_stripe_456' } },
    });
    (invoiceRepository.findByStripeId as jest.Mock).mockResolvedValue(invoice);

    const result = await useCase.execute({ payload: 'body', signature: 'sig' });

    expect(result.processed).toBe(true);
    expect(invoiceRepository.save).toHaveBeenCalledWith(invoice);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.failed',
        tenantId: 'tenant-1',
        payload: { invoiceId: 'inv-2', stripeInvoiceId: 'inv_stripe_456' },
      }),
    );
  });

  it('warns and does nothing when the invoice is unknown', async () => {
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'invoice.payment_succeeded',
      data: { object: { id: 'inv_stripe_unknown' } },
    });
    (invoiceRepository.findByStripeId as jest.Mock).mockResolvedValue(null);

    await useCase.execute({ payload: 'body', signature: 'sig' });

    expect(invoiceRepository.save).not.toHaveBeenCalled();
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('activates the subscription and publishes subscription.updated', async () => {
    const subscription = Subscription.create({
      id: 'sub-1',
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeSubscriptionId: 'sub_stripe_123',
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_stripe_123',
          status: 'active',
          current_period_start: 1700000000,
          current_period_end: 1700003600,
        },
      },
    });
    (subscriptionRepository.findByStripeId as jest.Mock).mockResolvedValue(
      subscription,
    );

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
    const saved = (subscriptionRepository.save as jest.Mock).mock
      .calls[0][0] as Subscription;
    expect(saved.status).toBe(SubscriptionStatus.ACTIVE);
    expect(subscription.currentPeriodStart).toEqual(
      new Date(1700000000 * 1000),
    );
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.updated',
        tenantId: 'tenant-1',
        payload: { subscriptionId: 'sub-1', status: SubscriptionStatus.ACTIVE },
      }),
    );
  });

  it('is idempotent for a replayed subscription update with identical state', async () => {
    const start = new Date(1700000000 * 1000);
    const end = new Date(1700003600 * 1000);
    const subscription = Subscription.create({
      id: 'sub-1',
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeSubscriptionId: 'sub_stripe_123',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: start,
      currentPeriodEnd: end,
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_stripe_123',
          status: 'active',
          current_period_start: 1700000000,
          current_period_end: 1700003600,
        },
      },
    });
    (subscriptionRepository.findByStripeId as jest.Mock).mockResolvedValue(
      subscription,
    );

    await useCase.execute({ payload: 'body', signature: 'sig' });

    expect(subscriptionRepository.save).toHaveBeenCalledWith(subscription);
    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });

  it('cancels the subscription on customer.subscription.updated with canceled status and publishes subscription.deleted', async () => {
    const subscription = Subscription.create({
      id: 'sub-cancel',
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeSubscriptionId: 'sub_stripe_canceled',
      status: SubscriptionStatus.ACTIVE,
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_stripe_canceled',
          status: 'canceled',
        },
      },
    });
    (subscriptionRepository.findByStripeId as jest.Mock).mockResolvedValue(
      subscription,
    );

    await useCase.execute({ payload: 'body', signature: 'sig' });

    const saved = (subscriptionRepository.save as jest.Mock).mock
      .calls[0][0] as Subscription;
    expect(saved.status).toBe(SubscriptionStatus.CANCELLED);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.deleted',
        tenantId: 'tenant-1',
        payload: { subscriptionId: 'sub-cancel' },
      }),
    );
  });

  it('is idempotent when subscription is already cancelled on updated event (no event)', async () => {
    const subscription = Subscription.create({
      id: 'sub-cancel',
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeSubscriptionId: 'sub_stripe_canceled',
      status: SubscriptionStatus.CANCELLED,
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_stripe_canceled',
          status: 'canceled',
        },
      },
    });
    (subscriptionRepository.findByStripeId as jest.Mock).mockResolvedValue(
      subscription,
    );

    await useCase.execute({ payload: 'body', signature: 'sig' });

    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
  });
  it('cancels the subscription and publishes subscription.deleted', async () => {
    const subscription = Subscription.create({
      id: 'sub-2',
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeSubscriptionId: 'sub_stripe_456',
    });
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_stripe_456' } },
    });
    (subscriptionRepository.findByStripeId as jest.Mock).mockResolvedValue(
      subscription,
    );

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
    expect(subscriptionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: SubscriptionStatus.CANCELLED }),
    );
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.deleted',
        tenantId: 'tenant-1',
        payload: { subscriptionId: 'sub-2' },
      }),
    );
  });

  it('logs but does not fail on unknown event type', async () => {
    (paymentGateway.verifyWebhook as jest.Mock).mockReturnValue({
      type: 'unknown.event',
      data: { object: {} },
    });

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
  });
});
