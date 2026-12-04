import type { EmailDomain } from './email-domain';
import type { Tenant } from './tenant.entity';

/** Bounded suffix attempts: `slug`, `slug-2`, ... `slug-20`. */
export const TENANT_SLUG_MAX_ATTEMPTS = 20;

/** PostgreSQL SQLSTATE raised on unique-index violations. */
export const UNIQUE_VIOLATION_CODE = '23505';

export type TenantResolution =
  | { action: 'join'; tenantId: string }
  | { action: 'create'; slug: string };

export type TenantConflictResolution =
  | { action: 'join'; tenantId: string }
  | { action: 'retry' };

export interface TenantResolutionFacts {
  emailDomain: EmailDomain | null;
  slug: string;
  byDomain: Tenant | null;
  bySlug: Tenant | null;
}

export interface TenantConflictFacts {
  emailDomain: EmailDomain | null;
  byDomain: Tenant | null;
  bySlug: Tenant | null;
}

/**
 * Pure domain service deciding how OAuth registration resolves a tenant.
 *
 * Anti-fusion / anti-squatting rules (SEC-1):
 * - Domain-first join: any login of a claimed domain rejoins its canonical
 *   tenant regardless of the local-part (slug).
 * - Slug-based join stays strictly intra-domain and requires a known incoming
 *   domain: an empty/null domain never joins, not even when the existing
 *   tenant also has no domain.
 * - Otherwise a new tenant is carved on the first free suffixed slug.
 *
 * It performs no I/O: the use case loads the facts and applies the decision.
 */
export class TenantResolver {
  /**
   * Decides a join when the already-loaded facts allow it, otherwise proposes
   * creating the tenant at the incoming slug (suffix selection happens in
   * `candidateSlug` while the use case probes free slugs).
   */
  decide(facts: TenantResolutionFacts): TenantResolution {
    const { emailDomain, slug, byDomain, bySlug } = facts;

    if (emailDomain && byDomain?.assertJoinableByDomain(emailDomain)) {
      return { action: 'join', tenantId: byDomain.id };
    }

    if (emailDomain && bySlug?.assertJoinableByDomain(emailDomain)) {
      return { action: 'join', tenantId: bySlug.id };
    }

    return { action: 'create', slug };
  }

  /**
   * Zero-based candidate: attempt 0 → `slug`, attempt 1 → `slug-2`, ...,
   * attempt 19 → `slug-20`. Returns null once the bounded attempts are spent.
   */
  candidateSlug(slug: string, attempt: number): string | null {
    if (
      !Number.isInteger(attempt) ||
      attempt < 0 ||
      attempt >= TENANT_SLUG_MAX_ATTEMPTS
    ) {
      return null;
    }
    return attempt === 0 ? slug : `${slug}-${attempt + 1}`;
  }

  /**
   * Decides after a unique-index violation (race with a concurrent insert).
   * The re-read tenant is joinable only through a known, identical domain;
   * otherwise the use case slides to the next suffixed candidate.
   */
  afterConflict(facts: TenantConflictFacts): TenantConflictResolution {
    const { emailDomain, byDomain, bySlug } = facts;
    const raced = byDomain ?? bySlug;

    if (emailDomain && raced?.assertJoinableByDomain(emailDomain)) {
      return { action: 'join', tenantId: raced.id };
    }

    return { action: 'retry' };
  }
}

/**
 * Detects a PostgreSQL unique violation without importing framework or driver
 * types. TypeORM's QueryFailedError exposes the SQLSTATE on its top-level
 * `code`; the tenant repository wraps it in a ConflictError that keeps the
 * driver error as `cause`.
 */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const candidate = error as { code?: unknown; cause?: unknown };
  if (candidate.code === UNIQUE_VIOLATION_CODE) {
    return true;
  }

  return (
    typeof candidate.cause === 'object' &&
    candidate.cause !== null &&
    (candidate.cause as { code?: unknown }).code === UNIQUE_VIOLATION_CODE
  );
}
