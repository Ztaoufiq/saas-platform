import { Subscription, SubscriptionStatus } from '../../../core/domain/subscription.entity';
import { toSubscriptionResponseDto } from './subscription-response.mapper';

describe('SubscriptionResponseMapper', () => {
  it('maps subscription to DTO without internal fields', () => {
    const subscription = Subscription.subscribe({
      id: 'sub-1',
      tenantId: 'tenant-1',
      stripeSubscriptionId: 'sub_stripe_1',
      stripeCustomerId: 'cus_1',
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date('2026-01-01T00:00:00.000Z'),
      currentPeriodEnd: new Date('2026-02-01T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      version: 3,
    });
    subscription.pullDomainEvents();

    const dto = toSubscriptionResponseDto(subscription);
    const keys = Object.keys(dto as object);
    expect(keys).not.toContain('version');
    expect(keys).not.toContain('domainEvents');
    expect(dto).toEqual({
      id: 'sub-1',
      tenantId: 'tenant-1',
      stripeSubscriptionId: 'sub_stripe_1',
      stripeCustomerId: 'cus_1',
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: '2026-01-01T00:00:00.000Z',
      currentPeriodEnd: '2026-02-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('converts null dates to null', () => {
    const subscription = Subscription.create({
      id: 'sub-2',
      tenantId: 'tenant-1',
      planId: 'pro',
      currentPeriodStart: null,
      currentPeriodEnd: null,
    });
    const dto = toSubscriptionResponseDto(subscription);
    expect(dto.currentPeriodStart).toBeNull();
    expect(dto.currentPeriodEnd).toBeNull();
  });
});
