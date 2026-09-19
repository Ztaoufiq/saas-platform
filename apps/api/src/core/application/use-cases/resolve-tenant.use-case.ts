import type { TenantRepository } from '../ports/tenant.repository';

export interface ResolveTenantResult {
  tenantId: string;
  joinedExisting: boolean;
}

export interface ResolveTenantInput {
  name: string;
  slug: string;
  emailDomain: string | null;
}

// Bounded suffix attempts (`slug`, `slug-2`, ... `slug-20`) before the last
// driver error bubbles up to the caller.
const MAX_SUFFIX_ATTEMPTS = 20;

// PostgreSQL SQLSTATE raised on unique-index violations.
const UNIQUE_VIOLATION_CODE = '23505';

/**
 * Resolves the tenant a user should land in at OAuth registration.
 *
 * Anti-fusion / anti-squatting rules:
 * - The normalized email domain is the primary join key: the partial unique
 *   index grants at most one tenant per non-null domain, so a second
 *   user of the same domain (even with a different local-part slug) rejoins
 *   it instead of crashing on the unique-index violation.
 * - A slug collision joins ONLY when the incoming email domain is known and
 *   equals the existing tenant's domain; anonymous profiles (no email) never
 *   join, so two of them cannot silently share a tenant.
 * - Otherwise a new tenant is carved on the first free suffixed slug.
 */
export class ResolveTenantUseCase {
  constructor(private readonly tenantRepository: TenantRepository) {}

  async execute(input: ResolveTenantInput): Promise<ResolveTenantResult> {
    // Normalize the incoming domain (trim + lowercase) before any lookup or
    // write: the equality contract lives here, callers may pass raw values.
    // An empty domain degrades to null so it is never stored nor joined on.
    const emailDomain = input.emailDomain?.trim().toLowerCase() || null;

    // Domain-first join: any login of a claimed domain rejoins its canonical
    // tenant regardless of the local-part (slug).
    if (emailDomain) {
      const existing =
        await this.tenantRepository.findByEmailDomain(emailDomain);
      if (existing) {
        return { tenantId: existing.id, joinedExisting: true };
      }
    }

    // Slug-based join stays strictly intra-domain and requires a known
    // incoming domain: an empty/null domain never joins, not even when the
    // existing tenant also has no domain.
    if (emailDomain) {
      const existing = await this.tenantRepository.findBySlug(input.slug);
      if (existing && existing.emailDomain === emailDomain) {
        return { tenantId: existing.id, joinedExisting: true };
      }
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_SUFFIX_ATTEMPTS; attempt++) {
      const candidate =
        attempt === 0 ? input.slug : `${input.slug}-${attempt + 1}`;

      const clash = await this.tenantRepository.findBySlug(candidate);
      if (!clash) {
        try {
          const tenant = await this.tenantRepository.create({
            name: input.name,
            slug: candidate,
            emailDomain,
          });
          return { tenantId: tenant.id, joinedExisting: false };
        } catch (error) {
          if (!this.isUniqueViolation(error)) {
            throw error;
          }
          // A concurrent insert won the race on a unique index: re-read by
          // domain (the canonical check) then by slug before sliding to the
          // next suffixed candidate, so a same-domain join wins over a
          // duplicate tenant.
          const raced = emailDomain
            ? (await this.tenantRepository.findByEmailDomain(emailDomain)) ??
              (await this.tenantRepository.findBySlug(candidate))
            : await this.tenantRepository.findBySlug(candidate);
          if (raced && raced.emailDomain === emailDomain && emailDomain) {
            return { tenantId: raced.id, joinedExisting: true };
          }
          lastError = error;
        }
      }
    }

    // Retries exhausted: surface the last unique-violation error (or a
    // descriptive failure) rather than guessing another slug.
    throw lastError ??
      new Error(`Could not allocate a unique tenant slug for "${input.slug}"`);
  }

  /**
   * Race detection relies on the generic `code` property (TypeORM's
   * QueryFailedError copies the driver error, including SQLSTATE, to its top
   * level) so core/ never imports driver or framework types.
   */
  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === UNIQUE_VIOLATION_CODE
    );
  }
}