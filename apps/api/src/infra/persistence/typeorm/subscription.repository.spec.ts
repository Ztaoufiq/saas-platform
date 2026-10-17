import type { Repository } from 'typeorm';
import { ConflictError } from '../../../core/errors/domain-error';
import { SubscriptionNotFoundError } from '../../../core/errors/subscription-not-found.error';
import {
  Subscription,
  SubscriptionStatus,
} from '../../../core/domain/subscription.entity';
import {
  SubscriptionEntity,
  SubscriptionStatusColumn,
} from './subscription.entity';
import { TransactionContextStorage } from './transaction-context';
import { TypeOrmSubscriptionRepository } from './subscription.repository';

const baseRow = (overrides: Partial<SubscriptionEntity> = {}): SubscriptionEntity =>
  ({
    id: 'sub-1',
    tenantId: 'tenant-a',
    stripeSubscriptionId: 'sub_stripe_1',
    stripeCustomerId: 'cus_1',
    planId: 'pro',
    status: SubscriptionStatusColumn.INCOMPLETE,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    version: 1,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as SubscriptionEntity;

const newSubscription = (version: number): Subscription =>
  Subscription.create({
    id: 'sub-1',
    tenantId: 'tenant-a',
    planId: 'pro',
    version,
  });

describe('TypeOrmSubscriptionRepository', () => {
  let repoMock: {
    findOne: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    find: jest.Mock;
  };
  let contextMock: { getActiveManager: jest.Mock };
  let repository: TypeOrmSubscriptionRepository;

  beforeEach(() => {
    repoMock = {
      findOne: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      find: jest.fn(),
    };
    contextMock = { getActiveManager: jest.fn().mockReturnValue(undefined) };
    repository = new TypeOrmSubscriptionRepository(
      repoMock as unknown as Repository<SubscriptionEntity>,
      contextMock as unknown as TransactionContextStorage,
    );
  });

  it('inserts when version is 0 and returns the persisted domain entity', async () => {
    repoMock.insert.mockResolvedValue({ identifiers: [{ id: 'sub-1' }] });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 1 }));

    const result = await repository.save(newSubscription(0));

    expect(repoMock.insert).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-a', version: 1 }),
    );
    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'sub-1', tenantId: 'tenant-a' },
    });
    expect(result).toBeInstanceOf(Subscription);
    expect(result.version).toBe(1);
  });

  it('updates with a tenant-scoped, version-scoped criteria and sets version+1', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(baseRow({ version: 2 }));

    const subscription = newSubscription(1);
    subscription.activate(
      new Date('2026-01-01T00:00:00.000Z'),
      new Date('2026-02-01T00:00:00.000Z'),
    );
    const result = await repository.save(subscription);

    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'sub-1', tenantId: 'tenant-a', version: 1 },
      expect.objectContaining({
        status: SubscriptionStatusColumn.ACTIVE,
        version: 2,
      }),
    );
    expect(result.version).toBe(2);
  });

  it('rejects with ConflictError on an optimistic lock mismatch', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });

    await expect(repository.save(newSubscription(1))).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(repository.save(newSubscription(1))).rejects.toMatchObject({
      code: 'SUBSCRIPTION.CONFLICT',
    });
  });

  it('throws SubscriptionNotFoundError when the reloaded row is missing', async () => {
    repoMock.update.mockResolvedValue({ affected: 1 });
    repoMock.findOne.mockResolvedValue(null);

    await expect(repository.save(newSubscription(1))).rejects.toBeInstanceOf(
      SubscriptionNotFoundError,
    );
    await expect(repository.save(newSubscription(1))).rejects.toMatchObject({
      code: 'SUBSCRIPTION.NOT_FOUND',
    });
  });

  it('inter-tenant isolation: update is scoped to tenantId', async () => {
    repoMock.update.mockResolvedValue({ affected: 0 });
    const subscription = Subscription.create({
      id: 'sub-1',
      tenantId: 'tenant-b',
      planId: 'pro',
      version: 1,
    });

    await expect(repository.save(subscription)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(repoMock.update).toHaveBeenCalledWith(
      { id: 'sub-1', tenantId: 'tenant-b', version: 1 },
      expect.any(Object),
    );
  });

  it('findById is tenant scoped', async () => {
    repoMock.findOne.mockResolvedValue(null);

    await repository.findById({ tenantId: 'tenant-a', id: 'sub-1' });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { id: 'sub-1', tenantId: 'tenant-a' },
    });
  });

  it('findByStripeId is not tenant scoped (webhook contract)', async () => {
    repoMock.findOne.mockResolvedValue(baseRow());

    const result = await repository.findByStripeId({
      stripeSubscriptionId: 'sub_stripe_1',
    });

    expect(repoMock.findOne).toHaveBeenCalledWith({
      where: { stripeSubscriptionId: 'sub_stripe_1' },
    });
    expect(result).toBeInstanceOf(Subscription);
    expect(result?.status).toBe(SubscriptionStatus.INCOMPLETE);
  });
});
