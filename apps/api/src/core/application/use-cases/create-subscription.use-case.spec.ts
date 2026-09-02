import { Subscription } from '../../domain/subscription.entity';
import { SubscriptionStatus } from '../../domain/subscription.entity';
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
    create: jest.fn(),
    updateStatus: jest.fn(),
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
  });

  it('creates a subscription and emits audit + subscription.created event', async () => {
    const created = Subscription.create({
      id: 'sub-1',
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeCustomerId: 'cus_ABC123',
      status: SubscriptionStatus.INCOMPLETE,
    });
    (subscriptionRepository.create as jest.Mock).mockResolvedValue(created);

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      stripeCustomerId: 'cus_ABC123',
      planId: 'pro',
    });

    expect(result.id).toBe('sub-1');
    expect(result.planId).toBe('pro');
    expect(transactionManager.runInTransaction).toHaveBeenCalledTimes(1);
    expect(subscriptionRepository.create).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      planId: 'pro',
      stripeCustomerId: 'cus_ABC123',
    });
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'subscription.created',
        tenantId: 'tenant-1',
        payload: {
          subscriptionId: 'sub-1',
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
      payload: { subscriptionId: 'sub-1', planId: 'pro' },
    });
  });

  it('creates a subscription without a stripe customer id', async () => {
    const created = Subscription.create({
      id: 'sub-2',
      tenantId: 'tenant-1',
      planId: 'free',
    });
    (subscriptionRepository.create as jest.Mock).mockResolvedValue(created);

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      planId: 'free',
    });

    expect(result.id).toBe('sub-2');
    expect(subscriptionRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ stripeCustomerId: null }),
    );
  });

  it('re-throws when repository.create fails and never publishes the event', async () => {
    const boom = new Error('db down');
    (subscriptionRepository.create as jest.Mock).mockRejectedValue(boom);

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
