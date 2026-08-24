import {
  Body,
  Controller,
  Get,
  HttpStatus,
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
import type { AuthResult } from '../../core/application/ports/auth-result';
import { AuthService } from './auth.service';
import { ExchangeTokenDto } from './dto/exchange-token.dto';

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
}
