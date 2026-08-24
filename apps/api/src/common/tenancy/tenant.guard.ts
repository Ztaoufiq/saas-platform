import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { TenantMismatchError, assertTenantAccess } from '@saas/shared-auth';
import { AuthenticatedRequest } from '../../infra/auth/current-user.decorator';
import { TENANT_HEADER } from './tenant.decorator';

@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenantId = request.headers[TENANT_HEADER];

    if (Array.isArray(tenantId)) {
      throw new UnauthorizedException('En-tête tenant invalide');
    }

    if (!tenantId) {
      throw new UnauthorizedException(`En-tête manquant : ${TENANT_HEADER}`);
    }

    if (request.user) {
      try {
        assertTenantAccess(request.user.tenantId, tenantId);
      } catch (error) {
        if (error instanceof TenantMismatchError) {
          throw new UnauthorizedException(
            'L’utilisateur n’appartient pas au tenant de la requête',
          );
        }
        throw error;
      }
    }

    return true;
  }
}
