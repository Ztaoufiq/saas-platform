import { EmailDomain } from '../../domain/email-domain';
import { Tenant } from '../../domain/tenant.entity';
import {
  isUniqueViolation,
  TenantResolver,
  TENANT_SLUG_MAX_ATTEMPTS,
} from '../../domain/tenant-resolver';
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

/**
 * Resolves the tenant a user should land in at OAuth registration.
 *
 * All decisions (domain-first join, intra-domain slug join, suffixed creation
 * and concurrent-insert race handling) are delegated to the framework-free
 * `TenantResolver`; this use case only owns repository access and the bounded
 * suffix loop.
 */
export class ResolveTenantUseCase {
  constructor(
    private readonly tenantRepository: TenantRepository,
    private readonly resolver: TenantResolver = new TenantResolver(),
  ) {}

  async execute(input: ResolveTenantInput): Promise<ResolveTenantResult> {
    // Normalization is centralized in the value object: trim + lowercase, and
    // an empty value degrades to null so it is never stored nor joined on.
    const emailDomain = EmailDomain.fromNullable(input.emailDomain);

    // Domain-first join: any login of a claimed domain rejoins its canonical
    // tenant regardless of the local-part (slug). Short-circuit before the
    // slug lookup so a claimed domain never depends on slug collisions.
    const byDomain = emailDomain
      ? await this.tenantRepository.findByEmailDomain(emailDomain.value)
      : null;

    const domainDecision = this.resolver.decide({
      emailDomain,
      slug: input.slug,
      byDomain,
      bySlug: null,
    });
    if (domainDecision.action === 'join') {
      return { tenantId: domainDecision.tenantId, joinedExisting: true };
    }

    // Slug-based join stays strictly intra-domain and requires a known
    // incoming domain: an empty/null domain never joins.
    const bySlug = emailDomain
      ? await this.tenantRepository.findBySlug(input.slug)
      : null;

    const slugDecision = this.resolver.decide({
      emailDomain,
      slug: input.slug,
      byDomain,
      bySlug,
    });
    if (slugDecision.action === 'join') {
      return { tenantId: slugDecision.tenantId, joinedExisting: true };
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < TENANT_SLUG_MAX_ATTEMPTS; attempt++) {
      const candidate = this.resolver.candidateSlug(input.slug, attempt);
      if (candidate === null) {
        break;
      }

      const clash = await this.tenantRepository.findBySlug(candidate);
      if (clash) {
        continue;
      }

      try {
        const tenant = Tenant.create({
          name: input.name,
          slug: candidate,
          emailDomain,
        });
        const saved = await this.tenantRepository.save(tenant);
        return { tenantId: saved.id, joinedExisting: false };
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }

        // A concurrent insert won the race on a unique index: re-read by
        // domain first (the canonical check). A domain hit short-circuits the
        // slug re-read, mirroring the pre-migration
        // `findByEmailDomain(d) ?? findBySlug(candidate)` chain (SEC-1
        // parity). This is safe: the domain lookup is an exact equality query
        // and `Tenant.emailDomain` is immutable (no update use case), so a
        // hit is always the same-domain tenant to join.
        const racedByDomain = emailDomain
          ? await this.tenantRepository.findByEmailDomain(emailDomain.value)
          : null;
        const racedBySlug = racedByDomain
          ? null
          : await this.tenantRepository.findBySlug(candidate);

        const conflictDecision = this.resolver.afterConflict({
          emailDomain,
          byDomain: racedByDomain,
          bySlug: racedBySlug,
        });
        if (conflictDecision.action === 'join') {
          return {
            tenantId: conflictDecision.tenantId,
            joinedExisting: true,
          };
        }
        lastError = error;
      }
    }

    // Retries exhausted: surface the last unique-violation error (or a
    // descriptive failure) rather than guessing another slug.
    throw (
      lastError ??
      new Error(`Could not allocate a unique tenant slug for "${input.slug}"`)
    );
  }
}
