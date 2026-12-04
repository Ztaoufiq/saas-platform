import { randomUUID } from 'node:crypto';
import { EmailDomain } from './email-domain';

export type TenantId = string;

/**
 * Tenant is the multi-tenant isolation boundary. It is intentionally
 * identity-like: no state transitions, no domain events and no optimistic
 * version (the row is immutable once created).
 */
export class Tenant {
  private constructor(
    public readonly id: TenantId,
    public readonly name: string,
    public readonly slug: string,
    public readonly emailDomain: string | null,
    public readonly createdAt: Date,
  ) {}

  static create(props: {
    id?: TenantId;
    name: string;
    slug: string;
    emailDomain?: EmailDomain | string | null;
    createdAt?: Date;
  }): Tenant {
    return new Tenant(
      props.id ?? randomUUID(),
      props.name,
      props.slug,
      Tenant.normalizeEmailDomain(props.emailDomain),
      props.createdAt ?? new Date(),
    );
  }

  /**
   * Joining a tenant through a slug requires a known email domain and the
   * exact same domain on the existing tenant. Anonymous profiles (null
   * domain) never join, not even another anonymous tenant.
   */
  assertJoinableByDomain(emailDomain: EmailDomain | null): boolean {
    return (
      emailDomain !== null &&
      this.emailDomain !== null &&
      emailDomain.value === this.emailDomain
    );
  }

  private static normalizeEmailDomain(
    emailDomain: EmailDomain | string | null | undefined,
  ): string | null {
    if (emailDomain === null || emailDomain === undefined) {
      return null;
    }
    if (emailDomain instanceof EmailDomain) {
      return emailDomain.value;
    }
    return EmailDomain.fromNullable(emailDomain)?.value ?? null;
  }
}
