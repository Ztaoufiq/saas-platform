import { EmailDomain } from './email-domain';
import { Tenant } from './tenant.entity';

describe('Tenant', () => {
  const createdAt = new Date('2026-01-01T00:00:00.000Z');

  describe('create', () => {
    it('rehydrates all identity fields', () => {
      const tenant = Tenant.create({
        id: 'tenant-1',
        name: 'Acme',
        slug: 'acme',
        emailDomain: 'acme.com',
        createdAt,
      });

      expect(tenant).toMatchObject({
        id: 'tenant-1',
        name: 'Acme',
        slug: 'acme',
        emailDomain: 'acme.com',
        createdAt,
      });
    });

    it('generates an id and a createdAt when omitted', () => {
      const tenant = Tenant.create({ name: 'Acme', slug: 'acme' });

      expect(tenant.id).toEqual(expect.any(String));
      expect(tenant.id.length).toBeGreaterThan(0);
      expect(tenant.createdAt).toBeInstanceOf(Date);
      expect(tenant.emailDomain).toBeNull();
    });

    it('normalizes a raw email domain', () => {
      const tenant = Tenant.create({
        name: 'Acme',
        slug: 'acme',
        emailDomain: '  Acme.COM ',
      });

      expect(tenant.emailDomain).toBe('acme.com');
    });

    it('accepts an EmailDomain value object', () => {
      const tenant = Tenant.create({
        name: 'Acme',
        slug: 'acme',
        emailDomain: EmailDomain.fromNullable('Acme.COM'),
      });

      expect(tenant.emailDomain).toBe('acme.com');
    });

    it('stores null for an empty or absent domain', () => {
      expect(
        Tenant.create({ name: 'Acme', slug: 'acme', emailDomain: '' })
          .emailDomain,
      ).toBeNull();
      expect(
        Tenant.create({ name: 'Acme', slug: 'acme', emailDomain: '   ' })
          .emailDomain,
      ).toBeNull();
      expect(Tenant.create({ name: 'Acme', slug: 'acme' }).emailDomain).toBeNull();
    });
  });

  describe('assertJoinableByDomain', () => {
    const tenant = Tenant.create({
      id: 'tenant-1',
      name: 'Acme',
      slug: 'acme',
      emailDomain: 'acme.com',
    });

    it('is true only when both domains are known and equal', () => {
      expect(
        tenant.assertJoinableByDomain(EmailDomain.fromNullable('acme.com')),
      ).toBe(true);
    });

    it('is false when the incoming domain is different', () => {
      expect(
        tenant.assertJoinableByDomain(EmailDomain.fromNullable('gmail.com')),
      ).toBe(false);
    });

    it('is false when the incoming domain is null', () => {
      expect(tenant.assertJoinableByDomain(null)).toBe(false);
    });

    it('is false when the tenant has no domain', () => {
      const anonymous = Tenant.create({
        id: 'tenant-anon',
        name: 'Anonymous',
        slug: 'user',
        emailDomain: null,
      });

      expect(
        anonymous.assertJoinableByDomain(EmailDomain.fromNullable('acme.com')),
      ).toBe(false);
      expect(anonymous.assertJoinableByDomain(null)).toBe(false);
    });
  });
});
