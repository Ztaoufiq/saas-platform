import { Invoice, InvoiceStatus } from '../../../core/domain/invoice.entity';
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
    create: jest.fn(),
    updateStatus: jest.fn(),
  };

  const subscriptionRepository: SubscriptionRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    updateStatus: jest.fn(),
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
  });

  it('throws PaymentFailedError on invalid signature', async () => {
    (paymentGateway.verifyWebhook as jest.Mock).mockImplementation(() => {
      throw new Error('Invalid signature');
    });

    await expect(
      useCase.execute({ payload: 'body', signature: 'bad' }),
    ).rejects.toBeInstanceOf(PaymentFailedError);
  });

  it('processes invoice.payment_succeeded event', async () => {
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
    (invoiceRepository.updateStatus as jest.Mock).mockResolvedValue(invoice);

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
    expect(invoiceRepository.updateStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        status: InvoiceStatus.PAID,
        stripeInvoiceId: 'inv_stripe_123',
      }),
    );
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'invoice.paid' }),
    );
  });

  it('processes invoice.payment_failed event', async () => {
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
    (invoiceRepository.updateStatus as jest.Mock).mockResolvedValue(invoice);

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
    expect(invoiceRepository.updateStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: InvoiceStatus.FAILED }),
    );
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.failed',
        tenantId: 'tenant-1',
        payload: { invoiceId: 'inv-2', stripeInvoiceId: 'inv_stripe_456' },
      }),
    );
  });

  it('processes customer.subscription.updated event', async () => {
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
    (subscriptionRepository.updateStatus as jest.Mock).mockResolvedValue(
      subscription,
    );

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
    expect(subscriptionRepository.updateStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: SubscriptionStatus.ACTIVE }),
    );
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.updated',
        tenantId: 'tenant-1',
        payload: { subscriptionId: 'sub-1', status: SubscriptionStatus.ACTIVE },
      }),
    );
  });

  it('processes customer.subscription.deleted event', async () => {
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
    (subscriptionRepository.updateStatus as jest.Mock).mockResolvedValue(
      subscription,
    );

    const result = await useCase.execute({
      payload: 'body',
      signature: 'sig',
    });

    expect(result.processed).toBe(true);
    expect(subscriptionRepository.updateStatus).toHaveBeenCalledWith(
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
