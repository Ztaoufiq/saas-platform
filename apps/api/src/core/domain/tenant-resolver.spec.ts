import { EmailDomain } from './email-domain';
import { Tenant } from './tenant.entity';
import {
  isUniqueViolation,
  TenantResolver,
  TENANT_SLUG_MAX_ATTEMPTS,
  UNIQUE_VIOLATION_CODE,
} from './tenant-resolver';

describe('TenantResolver', () => {
  const resolver = new TenantResolver();

  const acme = EmailDomain.fromNullable('acme.com');
  const gmail = EmailDomain.fromNullable('gmail.com');

  const tenant = (
    id: string,
    emailDomain: string | null,
    slug = 'john',
  ): Tenant =>
    Tenant.create({ id, name: 'John Doe', slug, emailDomain });

  describe('decide', () => {
    it.each([
      {
        name: 'joins by domain first, even when the slug differs',
        emailDomain: acme,
        byDomain: tenant('tenant-domain', 'acme.com', 'canonical'),
        bySlug: null,
        expected: { action: 'join', tenantId: 'tenant-domain' },
      },
      {
        name: 'joins by slug when the known domain matches',
        emailDomain: acme,
        byDomain: null,
        bySlug: tenant('tenant-slug', 'acme.com'),
        expected: { action: 'join', tenantId: 'tenant-slug' },
      },
      {
        name: 'creates when only the domain differs',
        emailDomain: acme,
        byDomain: null,
        bySlug: tenant('tenant-other', 'gmail.com'),
        expected: { action: 'create', slug: 'john' },
      },
      {
        name: 'creates when no tenant matches',
        emailDomain: acme,
        byDomain: null,
        bySlug: null,
        expected: { action: 'create', slug: 'john' },
      },
      {
        name: 'never joins with an unknown domain, even a domain-less slug match',
        emailDomain: null,
        byDomain: null,
        bySlug: tenant('tenant-anon', null),
        expected: { action: 'create', slug: 'john' },
      },
      {
        name: 'never joins with an unknown domain even against a domain tenant',
        emailDomain: null,
        byDomain: null,
        bySlug: tenant('tenant-acme', 'acme.com'),
        expected: { action: 'create', slug: 'john' },
      },
      {
        name: 'creates when the incoming domain is known but the tenant has none',
        emailDomain: acme,
        byDomain: null,
        bySlug: tenant('tenant-anon', null),
        expected: { action: 'create', slug: 'john' },
      },
    ])('$name', ({ emailDomain, byDomain, bySlug, expected }) => {
      expect(
        resolver.decide({
          emailDomain,
          slug: 'john',
          byDomain,
          bySlug,
        }),
      ).toEqual(expected);
    });

    it('prefers the domain match over a slug match when both are present', () => {
      expect(
        resolver.decide({
          emailDomain: acme,
          slug: 'john',
          byDomain: tenant('tenant-domain', 'acme.com', 'canonical'),
          bySlug: tenant('tenant-slug', 'acme.com'),
        }),
      ).toEqual({ action: 'join', tenantId: 'tenant-domain' });
    });

    it('does not join a mismatched domain even if the repository returned one', () => {
      expect(
        resolver.decide({
          emailDomain: gmail,
          slug: 'john',
          byDomain: tenant('tenant-domain', 'acme.com'),
          bySlug: null,
        }),
      ).toEqual({ action: 'create', slug: 'john' });
    });
  });

  describe('candidateSlug', () => {
    it.each([
      [0, 'john'],
      [1, 'john-2'],
      [2, 'john-3'],
      [18, 'john-19'],
      [19, 'john-20'],
    ])('attempt %i → %s', (attempt, expected) => {
      expect(resolver.candidateSlug('john', attempt)).toBe(expected);
    });

    it.each([-1, 20, 21, 1.5, Number.NaN])(
      'returns null for the out-of-range attempt %p',
      (attempt) => {
        expect(resolver.candidateSlug('john', attempt)).toBeNull();
      },
    );

    it('is bounded at 20 attempts', () => {
      expect(TENANT_SLUG_MAX_ATTEMPTS).toBe(20);
    });
  });

  describe('afterConflict', () => {
    it.each([
      {
        name: 'joins the tenant re-read by the same domain',
        emailDomain: acme,
        byDomain: tenant('tenant-domain', 'acme.com'),
        bySlug: null,
        expected: { action: 'join', tenantId: 'tenant-domain' },
      },
      {
        name: 'falls back to the tenant re-read by slug when the domain lookup is empty',
        emailDomain: acme,
        byDomain: null,
        bySlug: tenant('tenant-slug', 'acme.com'),
        expected: { action: 'join', tenantId: 'tenant-slug' },
      },
      {
        name: 'retries when the re-read slug belongs to another domain',
        emailDomain: acme,
        byDomain: null,
        bySlug: tenant('tenant-other', 'gmail.com'),
        expected: { action: 'retry' },
      },
      {
        name: 'retries when nothing was re-read',
        emailDomain: acme,
        byDomain: null,
        bySlug: null,
        expected: { action: 'retry' },
      },
      {
        name: 'retries with an unknown domain even against an anonymous tenant',
        emailDomain: null,
        byDomain: null,
        bySlug: tenant('tenant-anon', null),
        expected: { action: 'retry' },
      },
      {
        name: 'retries with an unknown domain even against a domain tenant',
        emailDomain: null,
        byDomain: null,
        bySlug: tenant('tenant-acme', 'acme.com'),
        expected: { action: 'retry' },
      },
      {
        name: 'does not fall back to the slug when the domain re-read mismatches',
        emailDomain: acme,
        byDomain: tenant('tenant-other', 'gmail.com'),
        bySlug: tenant('tenant-slug', 'acme.com'),
        expected: { action: 'retry' },
      },
    ])('$name', ({ emailDomain, byDomain, bySlug, expected }) => {
      expect(
        resolver.afterConflict({
          emailDomain,
          byDomain,
          bySlug,
        }),
      ).toEqual(expected);
    });
  });

  describe('isUniqueViolation', () => {
    it('detects the raw PostgreSQL SQLSTATE', () => {
      expect(isUniqueViolation({ code: UNIQUE_VIOLATION_CODE })).toBe(true);
    });

    it('detects a wrapped ConflictError cause', () => {
      expect(
        isUniqueViolation({
          code: 'Tenant.CONFLICT',
          cause: { code: UNIQUE_VIOLATION_CODE },
        }),
      ).toBe(true);
    });

    it.each([
      null,
      undefined,
      'boom',
      {},
      { code: '23503' },
      { code: 'Tenant.CONFLICT', cause: { code: '23503' } },
      { code: 'Tenant.CONFLICT', cause: null },
    ])('rejects the non-unique error %p', (error) => {
      expect(isUniqueViolation(error)).toBe(false);
    });
  });
});
