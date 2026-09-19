import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { OAuth2Client } from '../../infra/auth/oauth2.client';
import { ResolveTenantUseCase } from '../../core/application/use-cases/resolve-tenant.use-case';
import { RegisterUserUseCase } from '../../core/application/use-cases/register-user.use-case';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
import { User, UserRole } from '../../core/domain/user.entity';

describe('AuthService', () => {
  const oauthClient = {
    getAuthorizationUrl: jest.fn(),
    exchangeCode: jest.fn(),
    getUserProfile: jest.fn(),
  };
  const resolveTenant = { execute: jest.fn() };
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
        { provide: ResolveTenantUseCase, useValue: resolveTenant },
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

  it('échange le code, résout/crée le tenant et émet access + refresh tokens', async () => {
    oauthClient.exchangeCode.mockResolvedValue({ accessToken: 'token' });
    oauthClient.getUserProfile.mockResolvedValue({
      email: 'john@acme.com',
      displayName: 'John Doe',
      externalId: '123',
    });
    resolveTenant.execute.mockResolvedValue({
      tenantId: 'tenant-1',
      joinedExisting: false,
    });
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

    expect(resolveTenant.execute).toHaveBeenCalledWith({
      name: 'John Doe',
      slug: 'john',
      emailDomain: 'acme.com',
    });
    expect(registerUser.execute).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
    });
    expect(result.accessToken).toBeDefined();
    expect(result.refreshToken).toBeDefined();
    expect(result.refreshExpiresIn).toBe(604_800);
    expect(result.user).toMatchObject({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
    });
    expect(refreshTokenStore.save).toHaveBeenCalledWith(
      result.refreshToken,
      { userId: 'user-1', tenantId: 'tenant-1' },
      604_800_000,
    );
  });

  it('transmet le domaine en l’état (normalisation centralisée dans ResolveTenantUseCase)', async () => {
    oauthClient.exchangeCode.mockResolvedValue({ accessToken: 'token' });
    oauthClient.getUserProfile.mockResolvedValue({
      email: 'John@Acme.COM',
      displayName: 'John Doe',
      externalId: '123',
    });
    resolveTenant.execute.mockResolvedValue({
      tenantId: 'tenant-1',
      joinedExisting: true,
    });
    registerUser.execute.mockResolvedValue(
      User.create({
        id: 'user-1',
        tenantId: 'tenant-1',
        email: 'John@Acme.COM',
        displayName: 'John Doe',
        role: UserRole.Member,
      }),
    );

    await service.handleOAuthCallback('code-456');

    expect(resolveTenant.execute).toHaveBeenCalledWith({
      name: 'John Doe',
      slug: 'john',
      emailDomain: 'Acme.COM',
    });
  });

  it('passe emailDomain null et un slug de repli pour un profil sans email', async () => {
    oauthClient.exchangeCode.mockResolvedValue({ accessToken: 'token' });
    oauthClient.getUserProfile.mockResolvedValue({
      email: '',
      displayName: 'Anonymous',
      externalId: 'ext-anon',
    });
    resolveTenant.execute.mockResolvedValue({
      tenantId: 'tenant-anon',
      joinedExisting: false,
    });
    registerUser.execute.mockResolvedValue(
      User.create({
        id: 'user-anon',
        tenantId: 'tenant-anon',
        email: '',
        displayName: 'Anonymous',
        role: UserRole.Owner,
      }),
    );

    await service.handleOAuthCallback('code-anon');

    expect(resolveTenant.execute).toHaveBeenCalledWith({
      name: 'Anonymous',
      slug: 'user',
      emailDomain: null,
    });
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
