import { DomainError } from '../errors/domain-error';
import { Subscription, SubscriptionStatus } from './subscription.entity';

describe('Subscription', () => {
  describe('create', () => {
    it('defaults status to INCOMPLETE and version to 0', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
      });

      expect(subscription.status).toBe(SubscriptionStatus.INCOMPLETE);
      expect(subscription.version).toBe(0);
      expect(subscription.currentPeriodStart).toBeNull();
      expect(subscription.currentPeriodEnd).toBeNull();
    });

    it('trims the planId', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: '  pro  ',
      });

      expect(subscription.planId).toBe('pro');
    });


    it('defaults updatedAt to createdAt when omitted', () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
        createdAt,
      });

      expect(subscription.updatedAt).toEqual(createdAt);
    });

    it('rehydrates a legacy invalid value without throwing', () => {
      const subscription = Subscription.create({
        id: 'sub-legacy',
        tenantId: 'tenant-1',
        planId: '',
        status: SubscriptionStatus.INCOMPLETE,
      } as unknown as Parameters<typeof Subscription.create>[0]);

      expect(subscription.id).toBe('sub-legacy');
      expect(subscription.planId).toBe('');
    });
  });

  describe('subscribe', () => {
    it('records subscription.created with the billing payload', () => {
      const subscription = Subscription.subscribe({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
      });

      const events = subscription.pullDomainEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: 'subscription.created',
        tenantId: 'tenant-1',
        payload: {
          subscriptionId: 'sub-1',
          planId: 'pro',
          status: SubscriptionStatus.INCOMPLETE,
        },
      });
    });

    it.each(['', '   '])('rejects an empty planId (%p)', (planId) => {
      expect(() =>
        Subscription.subscribe({ id: 'sub-1', tenantId: 'tenant-1', planId }),
      ).toThrow(DomainError);
    });

    it('rejects a blank planId with the SUBSCRIPTION.INVALID code', () => {
      let thrown: unknown;
      try {
        Subscription.subscribe({ tenantId: 'tenant-1', planId: '   ' });
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(DomainError);
      expect(thrown).toMatchObject({ code: 'SUBSCRIPTION.INVALID' });
    });

    it('generates an id when none is provided', () => {
      const subscription = Subscription.subscribe({
        tenantId: 'tenant-1',
        planId: 'pro',
      });

      expect(subscription.id).toEqual(expect.any(String));
      expect(subscription.id.length).toBeGreaterThan(0);
    });
  });

  describe('activate', () => {
    it('sets ACTIVE + periods and records subscription.updated', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
      });
      const start = new Date('2026-01-01T00:00:00.000Z');
      const end = new Date('2026-02-01T00:00:00.000Z');

      subscription.activate(start, end);

      expect(subscription.status).toBe(SubscriptionStatus.ACTIVE);
      expect(subscription.currentPeriodStart).toEqual(start);
      expect(subscription.currentPeriodEnd).toEqual(end);
      expect(subscription.pullDomainEvents()).toEqual([
        expect.objectContaining({
          type: 'subscription.updated',
          payload: {
            subscriptionId: 'sub-1',
            status: SubscriptionStatus.ACTIVE,
          },
        }),
      ]);
    });

    it('is idempotent for the same status and same periods (no event)', () => {
      const start = new Date('2026-01-01T00:00:00.000Z');
      const end = new Date('2026-02-01T00:00:00.000Z');
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: start,
        currentPeriodEnd: end,
      });

      subscription.activate(start, end);

      expect(subscription.pullDomainEvents()).toHaveLength(0);
    });

    it('emits an event on a renewal (same status, new periods)', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: new Date('2026-01-01T00:00:00.000Z'),
        currentPeriodEnd: new Date('2026-02-01T00:00:00.000Z'),
      });

      subscription.activate(
        new Date('2026-02-01T00:00:00.000Z'),
        new Date('2026-03-01T00:00:00.000Z'),
      );

      expect(subscription.pullDomainEvents()).toEqual([
        expect.objectContaining({ type: 'subscription.updated' }),
      ]);
    });
  });

  describe('markPastDue / markIncomplete', () => {
    it('markPastDue records subscription.updated when changed', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
      });

      subscription.markPastDue(new Date(), new Date());

      expect(subscription.status).toBe(SubscriptionStatus.PAST_DUE);
      expect(subscription.pullDomainEvents()).toEqual([
        expect.objectContaining({
          type: 'subscription.updated',
          payload: {
            subscriptionId: 'sub-1',
            status: SubscriptionStatus.PAST_DUE,
          },
        }),
      ]);
    });

    it('markIncomplete is a no-op when already INCOMPLETE with the same periods', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
        status: SubscriptionStatus.INCOMPLETE,
      });

      subscription.markIncomplete(null, null);

      expect(subscription.pullDomainEvents()).toHaveLength(0);
    });
  });

  describe('cancel', () => {
    it('sets CANCELLED, clears periods and records subscription.deleted', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: new Date('2026-01-01T00:00:00.000Z'),
        currentPeriodEnd: new Date('2026-02-01T00:00:00.000Z'),
      });

      subscription.cancel();

      expect(subscription.status).toBe(SubscriptionStatus.CANCELLED);
      expect(subscription.currentPeriodStart).toBeNull();
      expect(subscription.currentPeriodEnd).toBeNull();
      expect(subscription.pullDomainEvents()).toEqual([
        expect.objectContaining({
          type: 'subscription.deleted',
          payload: { subscriptionId: 'sub-1' },
        }),
      ]);
    });

    it('is a no-op when already cancelled (no event)', () => {
      const subscription = Subscription.create({
        id: 'sub-1',
        tenantId: 'tenant-1',
        planId: 'pro',
        status: SubscriptionStatus.CANCELLED,
      });

      subscription.cancel();

      expect(subscription.pullDomainEvents()).toHaveLength(0);
    });
  });
});
