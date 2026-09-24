import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  TenantMismatchError,
  assertTenantAccess,
} from '@saas/shared-auth';
import type { AuthenticatedRequest } from './current-user.decorator';
import { TENANT_HEADER } from './tenant.decorator';

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Tenancy guard mirroring the API's TenantGuard using @saas/shared-auth
 * `assertTenantAccess`: the `x-tenant-id` header must be a uuid and match the
 * tenant embedded in the (already verified) access token.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  private readonly logger = new Logger(TenantGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const correlationId = (request as unknown as Record<string, unknown>)[
      'correlationId'
    ] as string | undefined;
    const tenantId = request.headers[TENANT_HEADER];

    if (Array.isArray(tenantId)) {
      throw new UnauthorizedException('En-tête tenant invalide');
    }

    if (!tenantId) {
      throw new UnauthorizedException(`En-tête manquant : ${TENANT_HEADER}`);
    }

    if (!UUID_V4_PATTERN.test(tenantId)) {
      throw new BadRequestException(
        `Format invalide : ${TENANT_HEADER} (uuid attendu)`,
      );
    }

    if (!request.user) {
      throw new UnauthorizedException('Authentification requise');
    }

    try {
      assertTenantAccess(request.user.tenantId, tenantId);
    } catch (error) {
      if (error instanceof TenantMismatchError) {
        this.logger.warn({
          message: 'Tenant mismatch attempted',
          userId: request.user.id,
          userTenantId: request.user.tenantId,
          requestedTenantId: tenantId,
          correlationId,
        });
        throw new UnauthorizedException(
          "L'utilisateur n'appartient pas au tenant de la requête",
        );
      }
      throw error;
    }

    return true;
  }
}