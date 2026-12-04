import { DomainError } from '../errors/domain-error';
import { EmailDomain } from './email-domain';

describe('EmailDomain', () => {
  describe('fromNullable', () => {
    it('normalizes with trim + lowercase', () => {
      const domain = EmailDomain.fromNullable('  Acme.COM ');

      expect(domain).not.toBeNull();
      expect(domain?.value).toBe('acme.com');
      expect(domain?.toString()).toBe('acme.com');
    });

    it.each([null, undefined, '', '   '])(
      'degrades an absent value %p to null',
      (raw) => {
        expect(EmailDomain.fromNullable(raw)).toBeNull();
      },
    );

    it('stays permissive for non-empty legacy/third-party domains', () => {
      // SEC-1: the resolution flow must never start rejecting domains that
      // were already accepted by the previous trim/lowercase normalization.
      expect(EmailDomain.fromNullable('not-a-domain')?.value).toBe(
        'not-a-domain',
      );
      expect(EmailDomain.fromNullable('local host')?.value).toBe('local host');
      // A shape `create` rejects (no dot) is still normalized and kept: the
      // stored historical value must remain resolvable byte-for-byte.
      expect(EmailDomain.fromNullable('ACME_CORP')?.value).toBe('acme_corp');
    });
  });

  describe('create', () => {
    it('accepts and normalizes a plausible domain', () => {
      expect(EmailDomain.create('Sub.Acme.COM').value).toBe('sub.acme.com');
    });

    it('accepts hyphens and numeric labels', () => {
      expect(EmailDomain.create('my-company1.co.uk').value).toBe(
        'my-company1.co.uk',
      );
    });

    it('accepts a label of exactly 63 characters (boundary)', () => {
      const label = 'a'.repeat(63);
      expect(EmailDomain.create(`${label}.com`).value).toBe(`${label}.com`);
    });

    it.each([
      '',
      '   ',
      'acme',
      '.acme.com',
      'acme.com.',
      'acme..com',
      'ac me.com',
      'acme_com',
      '-acme.com',
      'acme-.com',
      `a.${'b'.repeat(64)}.com`,
    ])('rejects the invalid domain %p', (raw) => {
      let thrown: unknown;
      try {
        EmailDomain.create(raw);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(DomainError);
      expect(thrown).toMatchObject({ code: 'TENANT.INVALID' });
    });

    it('rejects a domain longer than 253 characters', () => {
      const label = 'a'.repeat(60);
      const raw = Array.from({ length: 5 }, () => label).join('.');

      expect(() => EmailDomain.create(raw)).toThrow(DomainError);
    });
  });

  describe('isValid', () => {
    it.each(['acme.com', 'sub.acme.co.uk', 'a.b', 'my-company1.co.uk'])(
      'accepts the valid domain %p',
      (raw) => {
        expect(EmailDomain.isValid(raw)).toBe(true);
      },
    );

    it.each(['', 'acme', 'acme..com', 'acme.com.', '.acme.com', 'ac me.com'])(
      'rejects the invalid domain %p',
      (raw) => {
        expect(EmailDomain.isValid(raw)).toBe(false);
      },
    );
  });

  describe('equals', () => {
    const acme = EmailDomain.fromNullable('acme.com');

    it('is true for the same normalized value', () => {
      expect(acme?.equals(EmailDomain.fromNullable(' Acme.COM '))).toBe(true);
    });

    it('is false for a different value', () => {
      expect(acme?.equals(EmailDomain.fromNullable('gmail.com'))).toBe(false);
    });

    it('is false against null', () => {
      expect(acme?.equals(null)).toBe(false);
    });
  });
});
