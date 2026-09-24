import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../tenancy/current-user.decorator';
import { ROLES_KEY, type UserRole } from './roles.decorator';

/**
 * Guards a route with an allowed set of tenant roles, read from the metadata
 * set by `@Roles(...)`. Runs AFTER JwtVerifyingGuard + TenantGuard so
 * `request.user.role` is already trustworthy.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userRole = request.user?.role;

    if (!userRole || !requiredRoles.includes(userRole as UserRole)) {
      throw new ForbiddenException('Rôle owner ou admin requis');
    }

    return true;
  }
}