import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { InvalidAccessTokenPayloadError, validateAccessTokenPayload } from '@saas/shared-auth';
import type { AuthenticatedUser } from '@saas/shared-auth';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.secret', ''),
    });
  }

  validate(payload: unknown): AuthenticatedUser {
    try {
      return validateAccessTokenPayload(payload);
    } catch (error) {
      if (error instanceof InvalidAccessTokenPayloadError) {
        throw new UnauthorizedException('JWT invalide');
      }
      throw error;
    }
  }
}
