import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ResolveTenantUseCase } from '../../core/application/use-cases/resolve-tenant.use-case';
import { RegisterUserUseCase } from '../../core/application/use-cases/register-user.use-case';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
import type { AuthResult } from '../../core/application/ports/auth-result';
import { generateRefreshToken } from '../../infra/cache/redis-refresh-token-store.service';
import { OAuth2Client } from '../../infra/auth/oauth2.client';
import { parseDurationToMs } from '../../common/utils/duration';

export type { AuthResult };

interface TokenSubject {
  id: string;
  tenantId: string;
  email: string;
  role: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly oauthClient: OAuth2Client,
    private readonly resolveTenant: ResolveTenantUseCase,
    private readonly registerUser: RegisterUserUseCase,
    private readonly config: ConfigService,
    @Inject(REFRESH_TOKEN_STORE)
    private readonly refreshTokenStore: RefreshTokenStore,
  ) {}

  getOAuthAuthorizationUrl(state: string): string {
    return this.oauthClient.getAuthorizationUrl(state);
  }

  async handleOAuthCallback(code: string): Promise<AuthResult> {
    const tokens = await this.oauthClient.exchangeCode(code);
    const profile = await this.oauthClient.getUserProfile(tokens.accessToken);

    // Local-part-based slug with a safe fallback: an empty local part (or one
    // sanitized away) must never produce an empty slug, which would let two
    // anonymous profiles collide on ''.
    const localPart = profile.email.split('@')[0] ?? '';
    const slug =
      localPart.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'user';

    // Raw email domain: ResolveTenantUseCase owns the normalization (trim +
    // lowercase), keeping the equality contract in a single place. Profiles
    // without an email get null so they never join a foreign tenant, and the
    // empty string is never stored.
    const emailDomain = profile.email.includes('@')
      ? profile.email.slice(profile.email.indexOf('@') + 1)
      : null;

    const { tenantId } = await this.resolveTenant.execute({
      name: profile.displayName,
      slug,
      emailDomain,
    });
    const user = await this.registerUser.execute({
      tenantId,
      email: profile.email,
      displayName: profile.displayName,
    });

    return this.issueTokensFor(user);
  }

  /**
   * Issues a fresh access + refresh token pair. The refresh token is opaque
   * and stored hashed (TTL from jwt.refreshExpiresIn) by the refresh token
   * store; rotation happens through RotateRefreshTokenUseCase.
   */
  async issueTokensFor(user: TokenSubject): Promise<AuthResult> {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      tenantId: user.tenantId,
      email: user.email,
      role: user.role,
    });

    const expiresIn = this.config.get<string>('jwt.expiresIn', '15m');
    const refreshExpiresIn = this.config.get<string>(
      'jwt.refreshExpiresIn',
      '7d',
    );
    const refreshTtlMs = parseDurationToMs(refreshExpiresIn);

    const refreshToken = generateRefreshToken();
    await this.refreshTokenStore.save(
      refreshToken,
      { userId: user.id, tenantId: user.tenantId },
      refreshTtlMs,
    );

    return {
      accessToken,
      expiresIn: Math.floor(parseDurationToMs(expiresIn) / 1000),
      refreshToken,
      refreshExpiresIn: Math.floor(refreshTtlMs / 1000),
      user: {
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
    };
  }
}
