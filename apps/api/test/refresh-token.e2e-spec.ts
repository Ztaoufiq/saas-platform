import { INestApplication, ValidationPipe } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { registerAs } from '@nestjs/config';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import type { AuthResult } from '../src/core/application/ports/auth-result';
import {
  REFRESH_TOKEN_STORE,
} from '../src/core/application/ports/refresh-token.store';
import type {
  RefreshTokenStore,
} from '../src/core/application/ports/refresh-token.store';
import { OAUTH_STATE_STORE } from '../src/core/application/ports/oauth-state.store';
import { USER_REPOSITORY } from '../src/core/application/ports/user.repository';
import type {
  CountOwnersByTenantParams,
  CountUsersByTenantParams,
  DeleteUserParams,
  FindUserByEmailParams,
  FindUserParams,
  UserRepository,
} from '../src/core/application/ports/user.repository';
import type { CursorPage, CursorParams } from '../src/core/application/ports/pagination';
import { RegisterUserUseCase } from '../src/core/application/use-cases/register-user.use-case';
import { ResolveTenantUseCase } from '../src/core/application/use-cases/resolve-tenant.use-case';
import { RotateRefreshTokenUseCase } from '../src/core/application/use-cases/rotate-refresh-token.use-case';
import { User, UserRole } from '../src/core/domain/user.entity';
import { ConflictError } from '../src/core/errors/domain-error';
import { OAuth2Client } from '../src/infra/auth/oauth2.client';
import { OAuthExchangeService } from '../src/infra/cache/oauth-exchange.service';
import {
  generateRefreshToken,
  RedisRefreshTokenStore,
} from '../src/infra/cache/redis-refresh-token-store.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';

// Test-only configuration: mirrors the production jwt block without touching
// process.env or real infrastructure.
const jwtTestConfig = registerAs('jwt', () => ({
  secret: 'test-secret-e2e-0123456789abcdef',
  expiresIn: '15m',
  refreshExpiresIn: '7d',
}));

type JwtExpiresIn = NonNullable<JwtModuleOptions['signOptions']>['expiresIn'];

// In-memory UserRepository: lets this suite exercise the full HTTP flow
// (controller + use case + store on an in-memory cache) without PostgreSQL
// or a real Redis.
class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  async findById(params: FindUserParams): Promise<User | null> {
    const key = `${params.tenantId}:${params.id}`;
    return this.users.get(key) ?? null;
  }

  async findByEmail(params: FindUserByEmailParams): Promise<User | null> {
    for (const user of this.users.values()) {
      if (user.tenantId === params.tenantId && user.email === params.email) {
        return user;
      }
    }
    return null;
  }

  async save(user: User): Promise<User> {
    if (user.version === 0) {
      const toSave = User.create({
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        version: 1,
      });
      const key = `${toSave.tenantId}:${toSave.id}`;
      this.users.set(key, toSave);
      return toSave;
    }
    const key = `${user.tenantId}:${user.id}`;
    const existing = this.users.get(key);
    if (!existing || existing.version !== user.version) {
      throw new ConflictError('USER', 'modification concurrente détectée');
    }
    const toSave = User.create({
      id: user.id,
      tenantId: user.tenantId,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      version: user.version + 1,
    });
    this.users.set(key, toSave);
    return toSave;
  }

  async countByTenant(params: CountUsersByTenantParams): Promise<number> {
    let count = 0;
    for (const user of this.users.values()) {
      if (user.tenantId === params.tenantId) {
        count += 1;
      }
    }
    return count;
  }

  async countOwnersByTenant(
    params: CountOwnersByTenantParams,
  ): Promise<number> {
    let count = 0;
    for (const user of this.users.values()) {
      if (user.tenantId === params.tenantId && user.role === UserRole.Owner) {
        count += 1;
      }
    }
    return count;
  }

  async list(params: CursorParams): Promise<CursorPage<User>> {
    const items = [...this.users.values()].filter(
      (user) => user.tenantId === params.tenantId,
    );
    items.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const limit = Math.min(Math.max(params.limit, 1), 100);
    const page = items.slice(0, limit);
    return { items: page, nextCursor: null };
  }

  async delete(params: DeleteUserParams): Promise<void> {
    const key = `${params.tenantId}:${params.id}`;
    this.users.delete(key);
  }
}

describe('Auth refresh token rotation (e2e)', () => {
  let app: INestApplication;
  let authService: AuthService;
  let refreshTokenStore: RefreshTokenStore;
  let userRepository: UserRepository;

  const TENANT_ID = 'tenant-1';
  const USER_ID = 'tenant-1-john@acme.test';

  beforeAll(async () => {
    jest.setTimeout(30_000);

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [jwtTestConfig] }),
        JwtModule.registerAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (config: ConfigService): JwtModuleOptions => ({
            secret: config.get<string>('jwt.secret'),
            signOptions: {
              expiresIn: config.get<JwtExpiresIn>('jwt.expiresIn', '15m'),
            },
          }),
        }),
        // Default in-memory store of cache-manager: no Redis required.
        CacheModule.register(),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        OAuthExchangeService,
        { provide: REFRESH_TOKEN_STORE, useClass: RedisRefreshTokenStore },
        {
          provide: OAUTH_STATE_STORE,
          useValue: { save: jest.fn(), consume: jest.fn() },
        },
        {
          provide: OAuth2Client,
          useValue: {
            getAuthorizationUrl: jest.fn(),
            exchangeCode: jest.fn(),
            getUserProfile: jest.fn(),
          },
        },
        { provide: ResolveTenantUseCase, useValue: { execute: jest.fn() } },
        { provide: RegisterUserUseCase, useValue: { execute: jest.fn() } },
        { provide: USER_REPOSITORY, useClass: InMemoryUserRepository },
        {
          provide: RotateRefreshTokenUseCase,
          useFactory: (store: RefreshTokenStore, repo: UserRepository) =>
            new RotateRefreshTokenUseCase(store, repo),
          inject: [REFRESH_TOKEN_STORE, USER_REPOSITORY],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    authService = moduleRef.get(AuthService);
    refreshTokenStore = moduleRef.get(REFRESH_TOKEN_STORE);
    userRepository = moduleRef.get(USER_REPOSITORY);

    const user = User.register({
      id: USER_ID,
      tenantId: TENANT_ID,
      email: 'john@acme.test',
      displayName: 'John Doe',
      role: UserRole.Member,
    });
    await userRepository.save(user);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  const issueInitialPair = (): Promise<AuthResult> =>
    authService.issueTokensFor({
      id: USER_ID,
      tenantId: TENANT_ID,
      email: 'john@acme.test',
      role: 'member',
    });

  it('renouvelle la paire de tokens puis rejette le rejeu de l’ancien refresh token', async () => {
    const initial = await issueInitialPair();

    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.refreshToken });

    expect(first.status).toBe(200);
    expect(first.body.accessToken).toBeDefined();
    expect(first.body.refreshToken).toBeDefined();
    expect(first.body.refreshToken).not.toBe(initial.refreshToken);
    expect(first.body.refreshExpiresIn).toBe(604_800);
    expect(first.body.user).toMatchObject({
      id: USER_ID,
      tenantId: TENANT_ID,
      email: 'john@acme.test',
      role: 'member',
    });

    // Replay of the consumed token must fail (one-time rotation).
    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.refreshToken });

    expect(replay.status).toBe(401);
    expect(replay.body.error).toBe('REFRESH_TOKEN.INVALID');

    // The new pair keeps the session alive.
    const second = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.body.refreshToken });

    expect(second.status).toBe(200);
    expect(second.body.refreshToken).not.toBe(first.body.refreshToken);
  });

  it('retourne les claims frais après changement de rôle', async () => {
    const initial = await issueInitialPair();

    const promoted = await userRepository.findById({
      tenantId: TENANT_ID,
      id: USER_ID,
    });
    if (!promoted) {
      throw new Error('user fixture not found');
    }
    promoted.role = UserRole.Admin;
    promoted.updatedAt = new Date();
    await userRepository.save(promoted);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('admin');

    const demoted = await userRepository.findById({
      tenantId: TENANT_ID,
      id: USER_ID,
    });
    if (!demoted) {
      throw new Error('user fixture not found');
    }
    demoted.role = UserRole.Member;
    demoted.updatedAt = new Date();
    await userRepository.save(demoted);
  });

  it('rejette un refresh token inconnu (401)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: generateRefreshToken() });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('REFRESH_TOKEN.INVALID');
  });

  it('rejette un body invalide (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({});

    expect(res.status).toBe(400);
  });

  it('révoque via logout puis refuse le refresh (401), sans oracle d’existence', async () => {
    const initial = await issueInitialPair();

    const logout = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken: initial.refreshToken });

    expect(logout.status).toBe(204);

    const refreshAfterLogout = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.refreshToken });

    expect(refreshAfterLogout.status).toBe(401);

    // Idempotent: revoking again answers the same 204 (no existence oracle).
    const logoutAgain = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken: initial.refreshToken });

    expect(logoutAgain.status).toBe(204);
  });

  it('isolation : un refresh token lié à un autre tenant est refusé et révoqué', async () => {
    const forgedRaw = generateRefreshToken();
    await refreshTokenStore.save(
      forgedRaw,
      { userId: USER_ID, tenantId: 'tenant-other' },
      604_800_000,
    );

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: forgedRaw });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('REFRESH_TOKEN.INVALID');

    // The token is dead: replaying it fails too.
    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: forgedRaw });

    expect(replay.status).toBe(401);
  });
});
