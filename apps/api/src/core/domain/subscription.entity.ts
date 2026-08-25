import { TenantId } from './tenant.entity';

export type SubscriptionId = string;

export enum SubscriptionStatus {
  ACTIVE = 'active',
  PAST_DUE = 'past_due',
  CANCELLED = 'cancelled',
  INCOMPLETE = 'incomplete',
}

export class Subscription {
  private constructor(
    public readonly id: SubscriptionId,
    public readonly tenantId: TenantId,
    public readonly stripeSubscriptionId: string | null,
    public readonly stripeCustomerId: string | null,
    public readonly planId: string,
    public readonly status: SubscriptionStatus,
    public readonly currentPeriodStart: Date | null,
    public readonly currentPeriodEnd: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: SubscriptionId;
    tenantId: TenantId;
    stripeSubscriptionId?: string | null;
    stripeCustomerId?: string | null;
    planId: string;
    status?: SubscriptionStatus;
    currentPeriodStart?: Date | null;
    currentPeriodEnd?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
  }): Subscription {
    const now = new Date();
    return new Subscription(
      props.id,
      props.tenantId,
      props.stripeSubscriptionId ?? null,
      props.stripeCustomerId ?? null,
      props.planId,
      props.status ?? SubscriptionStatus.INCOMPLETE,
      props.currentPeriodStart ?? null,
      props.currentPeriodEnd ?? null,
      props.createdAt ?? now,
      props.updatedAt ?? now,
    );
  }
}
