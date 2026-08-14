import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { OAuthExchangeService } from '../../infra/cache/oauth-exchange.service';
import type { AuthResult } from '../../core/application/ports/auth-result';
import { AuthService } from './auth.service';
import { ExchangeTokenDto } from './dto/exchange-token.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly oauthExchange: OAuthExchangeService,
  ) {}

  @Get('login')
  login(@Res() res: Response): void {
    const state = randomUUID();
    const url = this.authService.getOAuthAuthorizationUrl(state);
    res.redirect(url);
  }

  @Get('oauth/callback')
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
