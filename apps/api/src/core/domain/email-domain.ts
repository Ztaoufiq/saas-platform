import { DomainError } from '../errors/domain-error';

const MAX_EMAIL_DOMAIN_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;
const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

/**
 * Immutable value object for the domain part of an email address.
 *
 * The tenant resolution flow uses the permissive `fromNullable` factory: it
 * normalizes (trim + lowercase) and treats an empty value as absent, but it
 * deliberately does not enforce the shape. Historical and third-party domains
 * that were already accepted must keep resolving exactly as before (SEC-1:
 * zero behavior regression). Strict shape validation stays available through
 * `create` for explicit callers.
 */
export class EmailDomain {
  private constructor(public readonly value: string) {}

  static create(raw: string): EmailDomain {
    const normalized = EmailDomain.normalize(raw);
    if (!normalized || !EmailDomain.isValid(normalized)) {
      throw new DomainError(
        `Invalid email domain: "${raw}"`,
        'TENANT.INVALID',
      );
    }
    return new EmailDomain(normalized);
  }

  static fromNullable(
    raw: string | null | undefined,
  ): EmailDomain | null {
    const normalized = EmailDomain.normalize(raw ?? '');
    return normalized ? new EmailDomain(normalized) : null;
  }

  static isValid(value: string): boolean {
    if (value.length === 0 || value.length > MAX_EMAIL_DOMAIN_LENGTH) {
      return false;
    }
    if (/\s/.test(value)) {
      return false;
    }

    const labels = value.split('.');
    if (labels.length < 2) {
      return false;
    }

    return labels.every(
      (label) =>
        label.length > 0 &&
        label.length <= MAX_LABEL_LENGTH &&
        LABEL_PATTERN.test(label),
    );
  }

  equals(other: EmailDomain | null): boolean {
    return other !== null && other.value === this.value;
  }

  toString(): string {
    return this.value;
  }

  private static normalize(raw: string): string {
    return raw.trim().toLowerCase();
  }
}
