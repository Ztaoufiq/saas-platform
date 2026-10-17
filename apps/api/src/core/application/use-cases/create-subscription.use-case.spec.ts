import { Subscription, SubscriptionStatus } from '../../domain/subscription.entity';
import { AuditGateway } from '../ports/audit-gateway';
import { DomainEventPublisher } from '../ports/domain-event-publisher';
import { LoggerPort } from '../ports/logger.port';
import { SubscriptionRepository } from '../ports/subscription.repository';
import type { TransactionManager } from '../ports/transaction-manager';
import { CreateSubscriptionUseCase } from './create-subscription.use-case';

describe('CreateSubscriptionUseCase', () => {
  const subscriptionRepository: SubscriptionRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
  };

  const domainEventPublisher: DomainEventPublisher = {
    publish: jest.fn(),
  };

  const auditGateway: AuditGateway = {
    emit: jest.fn(),
  };

  const logger: LoggerPort = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  const transactionManager: TransactionManager = {
    runInTransaction: jest.fn((fn) => fn({})),
  };

  const useCase = new CreateSubscriptionUseCase(
    subscriptionRepository,
    domainEventPublisher,
    auditGateway,
    transactionManager,
    logger,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (subscriptionRepository.save as jest.Mock).mockImplementation(
      async (e) => e,
    );
  });

  it('saves the aggregate and flushes subscription.created inside the transaction', async () => {
    const result = await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      stripeCustomerId: 'cus_ABC123',
      planId: 'pro',
    });

    expect(result.planId).toBe('pro');
    expect(transactionManager.runInTransaction).toHaveBeenCalledTimes(1);

    const saved = (subscriptionRepository.save as jest.Mock).mock
      .calls[0][0] as Subscription;
    expect(saved).toBeInstanceOf(Subscription);
    expect(saved).toMatchObject({
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeCustomerId: 'cus_ABC123',
      status: SubscriptionStatus.INCOMPLETE,
    });

    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.created',
        tenantId: 'tenant-1',
        payload: {
          subscriptionId: saved.id,
          planId: 'pro',
          status: SubscriptionStatus.INCOMPLETE,
        },
      }),
    );
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'subscription',
      payload: { subscriptionId: saved.id, planId: 'pro' },
    });
    expect(logger.log).toHaveBeenCalled();
  });

  it('saves before publishing the event', async () => {
    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      planId: 'pro',
    });

    const saveOrder = (subscriptionRepository.save as jest.Mock).mock
      .invocationCallOrder[0]!;
    const publishOrder = (domainEventPublisher.publish as jest.Mock).mock
      .invocationCallOrder[0]!;
    expect(saveOrder).toBeLessThan(publishOrder);
  });

  it('creates a subscription without a stripe customer id', async () => {
    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      planId: 'free',
    });

    const saved = (subscriptionRepository.save as jest.Mock).mock
      .calls[0][0] as Subscription;
    expect(saved.stripeCustomerId).toBeNull();
  });

  it('flushes the events recorded on the mutated aggregate, not the value returned by save', async () => {
    // A rehydrated instance has an empty event buffer: if the use case flushed
    // `saved` instead of the mutated `entity`, no event would be published.
    const rehydrated = Subscription.create({
      id: 'sub-persisted',
      tenantId: 'tenant-1',
      planId: 'pro',
      version: 1,
    });
    (subscriptionRepository.save as jest.Mock).mockResolvedValue(rehydrated);

    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      planId: 'pro',
    });

    expect(rehydrated.pullDomainEvents()).toHaveLength(0);
    expect(domainEventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.created',
        tenantId: 'tenant-1',
      }),
    );
  });

  it('re-throws when repository.save fails and never publishes the event', async () => {
    const boom = new Error('db down');
    (subscriptionRepository.save as jest.Mock).mockRejectedValue(boom);

    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        actorId: 'user-1',
        planId: 'pro',
      }),
    ).rejects.toBe(boom);

    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });
});
