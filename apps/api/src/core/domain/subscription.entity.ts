import { SubscriptionStatus, type SubscriptionId } from '@saas/shared';
import { randomUUID } from 'node:crypto';
import { DomainError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { DOMAIN_EVENT_TYPES } from './domain-event';
import { TenantId } from './tenant.entity';

// Re-exported so existing consumers (ports, use cases) keep importing these
// names from the domain layer without code changes. The single source of
// truth for value types is `@saas/shared`.
export type { SubscriptionId };
export { SubscriptionStatus };

const sameInstant = (a: Date | null, b: Date | null): boolean =>
  a === null || b === null ? a === b : a.getTime() === b.getTime();

export class Subscription extends AggregateRoot {
  private constructor(
    public readonly id: SubscriptionId,
    public readonly tenantId: TenantId,
    public stripeSubscriptionId: string | null,
    public stripeCustomerId: string | null,
    public readonly planId: string,
    public status: SubscriptionStatus,
    public currentPeriodStart: Date | null,
    public currentPeriodEnd: Date | null,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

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
    version?: number;
  }): Subscription {
    const planId = props.planId?.trim() ?? props.planId;

    const createdAt = props.createdAt ?? new Date();
    return new Subscription(
      props.id,
      props.tenantId,
      props.stripeSubscriptionId ?? null,
      props.stripeCustomerId ?? null,
      planId,
      props.status ?? SubscriptionStatus.INCOMPLETE,
      props.currentPeriodStart ?? null,
      props.currentPeriodEnd ?? null,
      createdAt,
      props.updatedAt ?? createdAt,
      props.version ?? 0,
    );
  }

  static subscribe(props: {
    id?: SubscriptionId;
    tenantId: TenantId;
    stripeSubscriptionId?: string | null;
    stripeCustomerId?: string | null;
    planId: string;
    status?: SubscriptionStatus;
    currentPeriodStart?: Date | null;
    currentPeriodEnd?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Subscription {
    const planId = props.planId?.trim();
    if (!planId) {
      throw new DomainError('planId is required', 'SUBSCRIPTION.INVALID');
    }

    const subscription = Subscription.create({
      ...props,
      id: props.id ?? randomUUID(),
      planId,
    });
    subscription.record({
      type: DOMAIN_EVENT_TYPES.SUBSCRIPTION_CREATED,
      tenantId: subscription.tenantId,
      occurredAt: new Date().toISOString(),
      payload: {
        subscriptionId: subscription.id,
        planId: subscription.planId,
        status: subscription.status,
      },
    });
    return subscription;
  }

  activate(
    start: Date | null,
    end: Date | null,
    now: Date = new Date(),
  ): void {
    if (this.applyStatus(SubscriptionStatus.ACTIVE, start, end, now)) {
      this.recordUpdated(now);
    }
  }

  markPastDue(
    start: Date | null,
    end: Date | null,
    now: Date = new Date(),
  ): void {
    if (this.applyStatus(SubscriptionStatus.PAST_DUE, start, end, now)) {
      this.recordUpdated(now);
    }
  }

  markIncomplete(
    start: Date | null,
    end: Date | null,
    now: Date = new Date(),
  ): void {
    if (this.applyStatus(SubscriptionStatus.INCOMPLETE, start, end, now)) {
      this.recordUpdated(now);
    }
  }

  cancel(now: Date = new Date()): void {
    if (this.status === SubscriptionStatus.CANCELLED) {
      return;
    }
    this.status = SubscriptionStatus.CANCELLED;
    this.currentPeriodStart = null;
    this.currentPeriodEnd = null;
    this.updatedAt = now;
    this.record({
      type: DOMAIN_EVENT_TYPES.SUBSCRIPTION_DELETED,
      tenantId: this.tenantId,
      occurredAt: now.toISOString(),
      payload: { subscriptionId: this.id },
    });
  }

  /**
   * Applies a status + period transition, returning whether anything actually
   * changed. A renewal (same status, different periods) is a change and must
   * emit an event.
   */
  private applyStatus(
    status: SubscriptionStatus,
    start: Date | null,
    end: Date | null,
    now: Date,
  ): boolean {
    const changed =
      this.status !== status ||
      !sameInstant(this.currentPeriodStart, start) ||
      !sameInstant(this.currentPeriodEnd, end);
    if (!changed) {
      return false;
    }
    this.status = status;
    this.currentPeriodStart = start;
    this.currentPeriodEnd = end;
    this.updatedAt = now;
    return true;
  }

  private recordUpdated(now: Date): void {
    this.record({
      type: DOMAIN_EVENT_TYPES.SUBSCRIPTION_UPDATED,
      tenantId: this.tenantId,
      occurredAt: now.toISOString(),
      payload: { subscriptionId: this.id, status: this.status },
    });
  }
}
