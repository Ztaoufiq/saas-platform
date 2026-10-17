import { SubscriptionStatus } from './subscription.entity';

/**
 * Pure domain mapping from a raw Stripe status string to the application
 * `SubscriptionStatus`. Unknown statuses default to INCOMPLETE (fail closed).
 */
export function mapStripeSubscriptionStatus(
  raw: string,
): SubscriptionStatus {
  switch (raw) {
    case 'active':
      return SubscriptionStatus.ACTIVE;
    case 'past_due':
      return SubscriptionStatus.PAST_DUE;
    case 'cancelled':
    case 'canceled':
      return SubscriptionStatus.CANCELLED;
    default:
      return SubscriptionStatus.INCOMPLETE;
  }
}
