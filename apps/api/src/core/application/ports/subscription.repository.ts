import { Subscription } from '../../domain/subscription.entity';

export interface FindSubscriptionParams {
  tenantId: string;
  id: string;
}

export interface ListSubscriptionsParams {
  tenantId: string;
}

export interface CreateSubscriptionParams {
  tenantId: string;
  planId: string;
  stripeCustomerId: string | null;
}

export interface UpdateSubscriptionStatusParams {
  tenantId: string;
  id: string;
  status: import('../../domain/subscription.entity').SubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
}

export interface FindSubscriptionByStripeIdParams {
  stripeSubscriptionId: string;
}

export interface SubscriptionRepository {
  findById(params: FindSubscriptionParams): Promise<Subscription | null>;
  findByStripeId(
    params: FindSubscriptionByStripeIdParams,
  ): Promise<Subscription | null>;
  list(params: ListSubscriptionsParams): Promise<Subscription[]>;
  create(params: CreateSubscriptionParams): Promise<Subscription>;
  updateStatus(params: UpdateSubscriptionStatusParams): Promise<Subscription>;
}

export const SUBSCRIPTION_REPOSITORY = Symbol('SUBSCRIPTION_REPOSITORY');
