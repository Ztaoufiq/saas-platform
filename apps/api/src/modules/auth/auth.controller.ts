import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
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
import type { Response } from 'express';
import { OAuthExchangeService } from '../../infra/cache/oauth-exchange.service';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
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
  ) {}

  @Get('login')
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiResponse(TOO_MANY_REQUESTS)
  login(@Res() res: Response): void {
    const state = randomUUID();
    const url = this.authService.getOAuthAuthorizationUrl(state);
    res.redirect(url);
  }

  @Get('oauth/callback')
  @Throttle(AUTH_PUBLIC_THROTTLE)
  @ApiResponse(TOO_MANY_REQUESTS)
  async oauthCallback(
    @Query('code') code: string,
    @Res() res: Response,
  ): Promise<void> {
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
