import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import {
  OAUTH_STATE_STORE,
  OAUTH_STATE_TTL_MS,
} from '../../core/application/ports/oauth-state.store';
import type { OAuthStateStore } from '../../core/application/ports/oauth-state.store';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
import type { AuthResult } from '../../core/application/ports/auth-result';
import { RotateRefreshTokenUseCase } from '../../core/application/use-cases/rotate-refresh-token.use-case';
import { OAuthExchangeService } from '../../infra/cache/oauth-exchange.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  const authService = {
    getOAuthAuthorizationUrl: jest.fn(),
    handleOAuthCallback: jest.fn(),
    issueTokensFor: jest.fn(),
  };
  const oauthExchange = {
    create: jest.fn(),
    consume: jest.fn(),
  };
  const rotateRefreshToken = { execute: jest.fn() };
  const refreshTokenStore = {
    save: jest.fn(),
    consume: jest.fn(),
    revoke: jest.fn(),
  };
  const oauthStateStore = {
    save: jest.fn(),
    consume: jest.fn(),
  };

  let controller: AuthController;

  const makeResponse = (): Response =>
    ({
      redirect: jest.fn(),
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    }) as unknown as Response;

  const makeRequest = (cookieHeader?: string): Request =>
    ({
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    }) as unknown as Request;

  const authResult: AuthResult = {
    accessToken: 'access-token',
    expiresIn: 900,
    refreshToken: 'refresh-token',
    refreshExpiresIn: 604_800,
    user: {
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.test',
      role: 'member',
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: OAuthExchangeService, useValue: oauthExchange },
        { provide: RotateRefreshTokenUseCase, useValue: rotateRefreshToken },
        {
          provide: REFRESH_TOKEN_STORE,
          useValue: refreshTokenStore as RefreshTokenStore,
        },
        {
          provide: OAUTH_STATE_STORE,
          useValue: oauthStateStore as OAuthStateStore,
        },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback?: unknown) => {
              const values: Record<string, unknown> = {
                'oauth.webAppUrl': 'http://localhost:3000',
                NODE_ENV: 'test',
              };
              return values[key] ?? fallback;
            },
          },
        },
      ],
    }).compile();

    controller = moduleRef.get(AuthController);
  });

  describe('login', () => {
    it('persiste le state, le lie au cookie httpOnly et redirige vers le provider', async () => {
      authService.getOAuthAuthorizationUrl.mockReturnValue(
        'https://provider/authorize?state=whatever',
      );
      const res = makeResponse();

      await controller.login(res);

      expect(oauthStateStore.save).toHaveBeenCalledTimes(1);
      const [savedState, ttl] = oauthStateStore.save.mock
        .calls[0] as [string, number];
      expect(ttl).toBe(OAUTH_STATE_TTL_MS);
      expect(authService.getOAuthAuthorizationUrl).toHaveBeenCalledWith(
        savedState,
      );
      expect(res.cookie).toHaveBeenCalledWith(
        'oauth_state',
        savedState,
        expect.objectContaining({
          httpOnly: true,
          sameSite: 'lax',
          secure: false,
          path: '/',
          maxAge: OAUTH_STATE_TTL_MS,
        }),
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'https://provider/authorize?state=whatever',
      );
    });
  });

  describe('oauthCallback', () => {
    it('accepte un state cohérent avec le cookie, le consomme puis échange le code', async () => {
      authService.handleOAuthCallback.mockResolvedValue(authResult);
      oauthExchange.create.mockResolvedValue('exchange-code');
      oauthStateStore.consume.mockResolvedValue(true);
      const res = makeResponse();

      await controller.oauthCallback(
        'code-1',
        'state-1',
        makeRequest('oauth_state=state-1'),
        res,
      );

      expect(oauthStateStore.consume).toHaveBeenCalledWith('state-1');
      expect(authService.handleOAuthCallback).toHaveBeenCalledWith('code-1');
      expect(oauthExchange.create).toHaveBeenCalledWith(authResult);
      expect(res.clearCookie).toHaveBeenCalledWith('oauth_state', {
        path: '/',
      });
      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/callback?code=exchange-code',
      );
    });

    it('rejette un state manquant (400) sans échanger le code', async () => {
      const res = makeResponse();

      await expect(
        controller.oauthCallback(
          'code-1',
          '',
          makeRequest('oauth_state=state-1'),
          res,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(oauthStateStore.consume).not.toHaveBeenCalled();
      expect(authService.handleOAuthCallback).not.toHaveBeenCalled();
    });

    it('rejette un state sans cookie oauth_state (400) sans consommer ni échanger', async () => {
      const res = makeResponse();

      await expect(
        controller.oauthCallback('code-1', 'state-1', makeRequest(), res),
      ).rejects.toThrow(BadRequestException);
      expect(oauthStateStore.consume).not.toHaveBeenCalled();
      expect(authService.handleOAuthCallback).not.toHaveBeenCalled();
    });

    it('rejette un state différent du cookie (400) sans consommer', async () => {
      const res = makeResponse();

      await expect(
        controller.oauthCallback(
          'code-1',
          'state-query',
          makeRequest('oauth_state=state-cookie'),
          res,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(oauthStateStore.consume).not.toHaveBeenCalled();
      expect(authService.handleOAuthCallback).not.toHaveBeenCalled();
    });

    it('rejette un state déjà consommé (400) sans échanger le code', async () => {
      authService.handleOAuthCallback.mockResolvedValue(authResult);
      oauthStateStore.consume.mockResolvedValue(false);
      const res = makeResponse();

      await expect(
        controller.oauthCallback(
          'code-1',
          'state-1',
          makeRequest('oauth_state=state-1'),
          res,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(oauthStateStore.consume).toHaveBeenCalledWith('state-1');
      expect(authService.handleOAuthCallback).not.toHaveBeenCalled();
    });
  });
});