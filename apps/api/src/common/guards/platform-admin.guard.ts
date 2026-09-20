import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ForbiddenError } from '../../core/errors/domain-error';
import type { AuthenticatedRequest } from '../../infra/auth/current-user.decorator';

/**
 * Grants access only to emails listed in `platformAdmin.emails`
 * (PLATFORM_ADMIN_EMAILS). Tenant owner/admin roles are tenant-scoped and must
 * never grant platform-wide visibility, hence this dedicated role.
 *
 * Fail-closed by design:
 * - no `request.user` (JwtAuthGuard/TenantGuard run first, but defense in depth)
 * - an empty allowlist (env not configured)
 * - a JWT email not present in the allowlist
 * all deny access with ForbiddenError → HTTP 403 Analytics.FORBIDDEN.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenError(
        'Analytics',
        'Platform admin role required for platform overview',
      );
    }

    const allowedEmails = this.config
      .get<string[]>('platformAdmin.emails', [])
      .map((email) => email.trim().toLowerCase());

    const userEmail = user.email?.trim().toLowerCase();
    if (!userEmail || !allowedEmails.includes(userEmail)) {
      throw new ForbiddenError(
        'Analytics',
        'Platform admin role required for platform overview',
      );
    }

    return true;
  }
}