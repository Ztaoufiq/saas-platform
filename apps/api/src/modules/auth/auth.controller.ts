import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { OAuthExchangeService } from '../../infra/cache/oauth-exchange.service';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
import {
  OAUTH_STATE_STORE,
  OAUTH_STATE_TTL_MS,
} from '../../core/application/ports/oauth-state.store';
import type { OAuthStateStore } from '../../core/application/ports/oauth-state.store';
import type { AuthResult } from '../../core/application/ports/auth-result';
import { RotateRefreshTokenUseCase } from '../../core/application/use-cases/rotate-refresh-token.use-case';
import { AuthService } from './auth.service';
import { ExchangeTokenDto } from './dto/exchange-token.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RevokeTokenDto } from './dto/revoke-token.dto';

// Stricter per-route limits on public auth endpoints (brute-force
// mitigation). ttl is in milliseconds (@nestjs/throttler v6). These overrides
// are only active while global throttling is enabled: with THROTTLE_ENABLED=false
// the global throttlers array is empty and route overrides are never evaluated.
const AUTH_PUBLIC_THROTTLE = {
  default: { limit: 10, ttl: 60_000 },
} as const;

const TOO_MANY_REQUESTS = {
  status: HttpStatus.TOO_MANY_REQUESTS,
  description:
    'Trop de requêtes : limite du rate limiter atteinte pour cette adresse IP',
} as const;

/** Name of the httpOnly cookie binding an OAuth state to the browser. */
const OAUTH_STATE_COOKIE = 'oauth_state';

/**
 * Reads a single cookie value from a raw `Cookie` request header. Returns null
 * when the header or the cookie is absent. Express exposes cookie headers as a
 * semicolon-separated list without url-decoding, so a plain split is enough.
 */
function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) continue;
    const cookieName = trimmed.slice(0, separatorIndex).trim();
    if (cookieName !== name) continue;
    const value = trimmed.slice(separatorIndex + 1).trim();
    return value.length > 0 ? value : null;
  }
  return null;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly oauthExchange: OAuthExchangeService,
    private readonly rotateRefreshToken: RotateRefreshTokenUseCase,
    @Inject(REFRESH_TOKEN_STORE)
    private readonly refreshTokenStore: RefreshTokenStore,
    @Inject(OAUTH_STATE_STORE)
    private readonly oauthStateStore: OAuthStateStore,
  ) {}

  @Get('login')
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiResponse(TOO_MANY_REQUESTS)
  @ApiOperation({
    summary:
      "Initie le flux OAuth2 : persiste un state anti-CSRF, le lie au navigateur via un cookie httpOnly, puis redirige vers le provider",
  })
  async login(@Res() res: Response): Promise<void> {
    const state = randomUUID();
    await this.oauthStateStore.save(state, OAUTH_STATE_TTL_MS);
    const url = this.authService.getOAuthAuthorizationUrl(state);
    res.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get<string>('NODE_ENV') === 'production',
      path: '/',
      maxAge: OAUTH_STATE_TTL_MS,
    });
    res.redirect(url);
  }

  @Get('oauth/callback')
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiOperation({
    summary:
      "Callback OAuth2 : vérifie le state anti-CSRF (query + cookie, one-time) avant tout échange de code",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      "Paramètre state manquant, cookie oauth_state absent ou incohérent, ou state inconnu/expiré/déjà consommé",
  })
  @ApiResponse(TOO_MANY_REQUESTS)
  async oauthCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    // Uniform 400 message: no oracle on whether the state is absent, mismatched
    // with the cookie, or already consumed.
    if (!state) {
      throw new BadRequestException('Paramètre state invalide');
    }

    // The state must be bound to the browser via the httpOnly cookie set at
    // login (anti login-CSRF): mismatch → reject without consuming the entry.
    const cookieState = readCookie(req.headers.cookie, OAUTH_STATE_COOKIE);
    if (!cookieState || cookieState !== state) {
      throw new BadRequestException('Paramètre state invalide');
    }

    // One-time: expired, unknown or already-consumed states are rejected
    // before any access code exchange happens.
    const valid = await this.oauthStateStore.consume(state);
    if (!valid) {
      throw new BadRequestException('Paramètre state invalide');
    }

    // State fully validated and consumed: drop the httpOnly cookie binding it
    // to the browser. On earlier 400 paths the cookie is kept so an attacker
    // cannot force a victim's cookie to be cleared.
    res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });

    const result = await this.authService.handleOAuthCallback(code);
    const exchangeCode = await this.oauthExchange.create(result);
    const webAppUrl = this.config.get<string>(
      'oauth.webAppUrl',
      'http://localhost:3000',
    );
    const url = new URL('/callback', webAppUrl);
    url.searchParams.set('code', exchangeCode);
    res.redirect(url.toString());
  }

  @Post('exchange')
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiResponse(TOO_MANY_REQUESTS)
  @ApiOperation({ summary: "Échange un code d'usage unique contre des tokens" })
  @ApiBody({ type: ExchangeTokenDto })
  @ApiCreatedResponse({
    description: 'Authentification réussie (jeton + utilisateur)',
  })
  async exchange(@Body() dto: ExchangeTokenDto): Promise<AuthResult> {
    const result = await this.oauthExchange.consume(dto.code);
    if (!result) {
      throw new UnauthorizedException("Code d'échange invalide ou expiré");
    }
    return result;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiResponse(TOO_MANY_REQUESTS)
  @ApiOperation({
    summary:
      "Renouvelle la paire access+refresh token à partir d'un refresh token (rotation one-time)",
  })
  @ApiBody({ type: RefreshTokenDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Nouvelle paire de tokens émise',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Refresh token invalide, déjà consommé, révoqué ou expiré',
  })
  async refresh(@Body() dto: RefreshTokenDto): Promise<AuthResult> {
    const rotated = await this.rotateRefreshToken.execute({
      refreshToken: dto.refreshToken,
    });
    return this.authService.issueTokensFor(rotated.user);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiResponse(TOO_MANY_REQUESTS)
  @ApiOperation({ summary: 'Révoque un refresh token (logout)' })
  @ApiBody({ type: RevokeTokenDto })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description:
      'Refresh token révoqué ; réponse identique que le token existe ou non (pas d’oracle d’existence)',
  })
  async logout(@Body() dto: RevokeTokenDto): Promise<void> {
    await this.refreshTokenStore.revoke(dto.refreshToken);
  }
}
