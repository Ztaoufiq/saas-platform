import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { OAuth2Client } from '../../infra/auth/oauth2.client';
import { CreateTenantUseCase } from '../../core/application/use-cases/create-tenant.use-case';
import { GetTenantBySlugUseCase } from '../../core/application/use-cases/get-tenant-by-slug.use-case';
import { RegisterUserUseCase } from '../../core/application/use-cases/register-user.use-case';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
import { Tenant } from '../../core/domain/tenant.entity';
import { User, UserRole } from '../../core/domain/user.entity';
import { ConflictError } from '../../core/errors/domain-error';

describe('AuthService', () => {
  const oauthClient = {
    getAuthorizationUrl: jest.fn(),
    exchangeCode: jest.fn(),
    getUserProfile: jest.fn(),
  };
  const createTenant = { execute: jest.fn() };
  const getTenantBySlug = { execute: jest.fn() };
  const registerUser = { execute: jest.fn() };
  const refreshTokenStore = {
    save: jest.fn(),
    consume: jest.fn(),
    revoke: jest.fn(),
  };

  let service: AuthService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ secret: 'test-secret-at-least-16-chars', signOptions: { expiresIn: '15m' } }),
      ],
      providers: [
        AuthService,
        { provide: OAuth2Client, useValue: oauthClient },
        { provide: CreateTenantUseCase, useValue: createTenant },
        { provide: GetTenantBySlugUseCase, useValue: getTenantBySlug },
        { provide: RegisterUserUseCase, useValue: registerUser },
        { provide: REFRESH_TOKEN_STORE, useValue: refreshTokenStore as RefreshTokenStore },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback?: unknown) => {
              const values: Record<string, unknown> = {
                'oauth.authorizationUrl': 'https://provider/authorize',
                'oauth.clientId': 'id',
                'oauth.redirectUri': 'http://localhost/cb',
                'jwt.expiresIn': '15m',
                'jwt.refreshExpiresIn': '7d',
              };
              return values[key] ?? fallback;
            },
          },
        },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  it('génère une URL d’autorisation OAuth2', () => {
    oauthClient.getAuthorizationUrl.mockReturnValue('https://provider/auth?code=state');

    expect(service.getOAuthAuthorizationUrl('state')).toBe(
      'https://provider/auth?code=state',
    );
  });

  it('échange le code, upsert tenant+user et émet access + refresh tokens', async () => {
    oauthClient.exchangeCode.mockResolvedValue({ accessToken: 'token' });
    oauthClient.getUserProfile.mockResolvedValue({
      email: 'john@acme.com',
      displayName: 'John Doe',
      externalId: '123',
    });
    createTenant.execute.mockRejectedValue(
      new ConflictError('Tenant', 'slug acme déjà utilisé'),
    );
    getTenantBySlug.execute.mockResolvedValue(
      Tenant.create({ id: 'tenant-1', name: 'John Doe', slug: 'johnacmecom' }),
    );
    registerUser.execute.mockResolvedValue(
      User.create({
        id: 'user-1',
        tenantId: 'tenant-1',
        email: 'john@acme.com',
        displayName: 'John Doe',
        role: UserRole.Member,
      }),
    );

    const result = await service.handleOAuthCallback('code-123');

    expect(result.accessToken).toBeDefined();
    expect(result.refreshToken).toBeDefined();
    expect(result.refreshExpiresIn).toBe(604_800);
    expect(result.user).toMatchObject({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
    });
    expect(getTenantBySlug.execute).toHaveBeenCalled();
    expect(refreshTokenStore.save).toHaveBeenCalledWith(
      result.refreshToken,
      { userId: 'user-1', tenantId: 'tenant-1' },
      604_800_000,
    );
  });

  it('issueTokensFor émet des refresh tokens distincts à chaque appel', async () => {
    const first = await service.issueTokensFor({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      role: 'member',
    });
    const second = await service.issueTokensFor({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      role: 'member',
    });

    expect(first.refreshToken).not.toBe(second.refreshToken);
    expect(first.expiresIn).toBe(900);
    expect(refreshTokenStore.save).toHaveBeenCalledTimes(2);
  });
});
