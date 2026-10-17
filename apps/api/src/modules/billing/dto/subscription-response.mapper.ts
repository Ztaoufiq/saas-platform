import type { Subscription } from '../../../core/domain/subscription.entity';
import { SubscriptionResponseDto } from './subscription-response.dto';

export function toSubscriptionResponseDto(
  subscription: Subscription,
): SubscriptionResponseDto {
  return {
    id: subscription.id,
    tenantId: subscription.tenantId,
    stripeSubscriptionId: subscription.stripeSubscriptionId,
    stripeCustomerId: subscription.stripeCustomerId,
    planId: subscription.planId,
    status: subscription.status,
    currentPeriodStart: subscription.currentPeriodStart
      ? subscription.currentPeriodStart.toISOString()
      : null,
    currentPeriodEnd: subscription.currentPeriodEnd
      ? subscription.currentPeriodEnd.toISOString()
      : null,
    createdAt: subscription.createdAt.toISOString(),
    updatedAt: subscription.updatedAt.toISOString(),
  };
}
