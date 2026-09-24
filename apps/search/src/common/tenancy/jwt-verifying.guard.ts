import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InvalidAccessTokenPayloadError,
  validateAccessTokenPayload,
} from '@saas/shared-auth';
import { JsonWebTokenError, TokenExpiredError, verify } from 'jsonwebtoken';
import type { AuthenticatedRequest } from './current-user.decorator';

/**
 * Local JWT guard for the search API (no passport). It verifies the signature
 * with the shared JWT_SECRET (HS256, same as the API), checks `exp`, narrows
 * the claims through @saas/shared-auth `validateAccessTokenPayload` and
 * attaches the AuthenticatedUser to the request for TenantGuard/repositories.
 *
 * Fail-closed: a missing/empty JWT_SECRET rejects every request (the worker
 * process does not need it, the HTTP API must not silently accept tokens).
 */
@Injectable()
export class JwtVerifyingGuard implements CanActivate {
  private readonly logger = new Logger(JwtVerifyingGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentification requise');
    }

    const token = authorization.slice('Bearer '.length).trim();
    if (token.length === 0) {
      throw new UnauthorizedException('Authentification requise');
    }

    const secret = this.config.get<string>('JWT_SECRET', '');
    if (secret.length === 0) {
      this.logger.error(
        'JWT_SECRET not configured — refusing to verify access tokens',
      );
      throw new UnauthorizedException('Authentification requise');
    }

    let claims: unknown;
    try {
      claims = verify(token, secret, { algorithms: ['HS256'] });
    } catch (error) {
      if (
        error instanceof TokenExpiredError ||
        error instanceof JsonWebTokenError
      ) {
        throw new UnauthorizedException('JWT invalide ou expiré');
      }
      throw error;
    }

    try {
      request.user = validateAccessTokenPayload(claims);
    } catch (error) {
      if (error instanceof InvalidAccessTokenPayloadError) {
        throw new UnauthorizedException('JWT invalide');
      }
      throw error;
    }

    return true;
  }
}