import { SubscriptionStatus } from './subscription.entity';
import { mapStripeSubscriptionStatus } from './subscription-status.mapper';

describe('mapStripeSubscriptionStatus', () => {
  it.each([
    ['active', SubscriptionStatus.ACTIVE],
    ['past_due', SubscriptionStatus.PAST_DUE],
    ['cancelled', SubscriptionStatus.CANCELLED],
    ['canceled', SubscriptionStatus.CANCELLED],
    ['incomplete', SubscriptionStatus.INCOMPLETE],
    ['trialing', SubscriptionStatus.INCOMPLETE],
    ['whatever', SubscriptionStatus.INCOMPLETE],
    ['', SubscriptionStatus.INCOMPLETE],
  ])('maps %p to %p', (raw, expected) => {
    expect(mapStripeSubscriptionStatus(raw)).toBe(expected);
  });
});
