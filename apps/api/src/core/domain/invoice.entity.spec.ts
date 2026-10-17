import { DomainError } from '../errors/domain-error';
import { Invoice, InvoiceStatus } from './invoice.entity';

describe('Invoice', () => {
  describe('create', () => {
    it('defaults status to DRAFT, currency to usd and version to 0', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
      });

      expect(invoice.status).toBe(InvoiceStatus.DRAFT);
      expect(invoice.currency).toBe('usd');
      expect(invoice.version).toBe(0);
      expect(invoice.stripeInvoiceId).toBeNull();
      expect(invoice.paidAt).toBeNull();
    });

    it('normalizes the currency (trim + lowercase)', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
        currency: '  EUR ',
      });

      expect(invoice.currency).toBe('eur');
    });

    it('defaults updatedAt to createdAt when omitted', () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
        createdAt,
      });

      expect(invoice.updatedAt).toEqual(createdAt);
    });

    it('rehydrates a legacy invalid value without throwing', () => {
      const invoice = Invoice.create({
        id: 'inv-legacy',
        tenantId: 'tenant-1',
        amountCents: 0,
        currency: 'usd',
      } as unknown as Parameters<typeof Invoice.create>[0]);

      expect(invoice.id).toBe('inv-legacy');
      expect(invoice.amountCents).toBe(0);
    });


  });

  describe('register', () => {
    it('records invoice.created with the billing payload', () => {
      const invoice = Invoice.register({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 2999,
        currency: 'USD',
      });

      const events = invoice.pullDomainEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: 'invoice.created',
        tenantId: 'tenant-1',
        payload: { invoiceId: 'inv-1', amountCents: 2999, currency: 'usd' },
      });
      expect(typeof events[0]?.occurredAt).toBe('string');
    });

    it.each([0, -1, 1.5, NaN])(
      'rejects an invalid amountCents (%p)',
      (amountCents) => {
        expect(() =>
          Invoice.register({
            id: 'inv-1',
            tenantId: 'tenant-1',
            amountCents,
          }),
        ).toThrow(DomainError);
      },
    );

    it('rejects a non-positive or fractional amount with the INVOICE.INVALID code', () => {
      for (const amountCents of [0, -1, 1.5]) {
        let thrown: unknown;
        try {
          Invoice.register({ tenantId: 'tenant-1', amountCents });
        } catch (error) {
          thrown = error;
        }

        expect(thrown).toBeInstanceOf(DomainError);
        expect(thrown).toMatchObject({ code: 'INVOICE.INVALID' });
      }
    });

    it('generates an id when none is provided', () => {
      const invoice = Invoice.register({
        tenantId: 'tenant-1',
        amountCents: 1000,
      });

      expect(invoice.id).toEqual(expect.any(String));
      expect(invoice.id.length).toBeGreaterThan(0);
    });
  });

  describe('markPaid', () => {
    it('sets status/paidAt and records invoice.paid', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
      });
      const now = new Date('2026-02-01T00:00:00.000Z');

      invoice.markPaid('in_stripe_1', now);

      expect(invoice.status).toBe(InvoiceStatus.PAID);
      expect(invoice.stripeInvoiceId).toBe('in_stripe_1');
      expect(invoice.paidAt).toEqual(now);
      expect(invoice.updatedAt).toEqual(now);
      expect(invoice.pullDomainEvents()).toEqual([
        expect.objectContaining({
          type: 'invoice.paid',
          payload: { invoiceId: 'inv-1', stripeInvoiceId: 'in_stripe_1' },
        }),
      ]);
    });

    it('is idempotent when already paid (no event)', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
        status: InvoiceStatus.PAID,
        stripeInvoiceId: 'in_stripe_1',
      });

      invoice.markPaid('in_stripe_1');

      expect(invoice.pullDomainEvents()).toHaveLength(0);
    });
  });

  describe('markFailed', () => {
    it('sets status and clears paidAt, records invoice.failed', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
        paidAt: new Date(),
      });
      const now = new Date('2026-03-01T00:00:00.000Z');

      invoice.markFailed('in_stripe_2', now);

      expect(invoice.status).toBe(InvoiceStatus.FAILED);
      expect(invoice.stripeInvoiceId).toBe('in_stripe_2');
      expect(invoice.paidAt).toBeNull();
      expect(invoice.updatedAt).toEqual(now);
      expect(invoice.pullDomainEvents()).toEqual([
        expect.objectContaining({
          type: 'invoice.failed',
          payload: { invoiceId: 'inv-1', stripeInvoiceId: 'in_stripe_2' },
        }),
      ]);
    });

    it('is idempotent when already failed (no event)', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
        status: InvoiceStatus.FAILED,
      });

      invoice.markFailed('in_stripe_2');

      expect(invoice.pullDomainEvents()).toHaveLength(0);
    });
  });

  describe('cancel', () => {
    it('cancels without recording any event', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
      });
      const now = new Date('2026-04-01T00:00:00.000Z');

      invoice.cancel(now);

      expect(invoice.status).toBe(InvoiceStatus.CANCELLED);
      expect(invoice.updatedAt).toEqual(now);
      expect(invoice.pullDomainEvents()).toHaveLength(0);
    });

    it('is a no-op when already cancelled', () => {
      const invoice = Invoice.create({
        id: 'inv-1',
        tenantId: 'tenant-1',
        amountCents: 1000,
        status: InvoiceStatus.CANCELLED,
      });
      const updatedAt = invoice.updatedAt;

      invoice.cancel(new Date('2026-05-01T00:00:00.000Z'));

      expect(invoice.updatedAt).toEqual(updatedAt);
    });
  });
});
