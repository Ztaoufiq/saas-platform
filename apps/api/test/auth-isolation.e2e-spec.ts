import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { OAuth2Client } from '../src/infra/auth/oauth2.client';
import type { OAuthProfile } from '../src/infra/auth/oauth2.client';
import type { AuthResult } from '../src/core/application/ports/auth-result';

const TENANT_UUID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TENANT_UUID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('Auth isolation e2e (tenant-isolation)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let tokenA: string;
  let oauthClient: {
    getAuthorizationUrl: jest.Mock;
    exchangeCode: jest.Mock;
    getUserProfile: jest.Mock;
  };

  beforeAll(async () => {
    jest.setTimeout(30_000);

    oauthClient = {
      getAuthorizationUrl: jest.fn(),
      exchangeCode: jest.fn(),
      getUserProfile: jest.fn(),
    };
    oauthClient.getAuthorizationUrl.mockReturnValue(
      'https://provider.test/authorize',
    );

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OAuth2Client)
      .useValue(oauthClient)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = app.get(DataSource);

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    const jwt = new JwtService({ secret });
    tokenA = jwt.sign({
      sub: 'user-a',
      tenantId: TENANT_UUID_A,
      email: 'user-a@acme.test',
      role: 'member',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    // Clears mock call history (implementations set in beforeAll persist) so
    // per-test assertions such as exchangeCode "not toHaveBeenCalled" stay
    // scoped. The OAuth-flow tests assert on tenant resolution; erase state so
    // every test starts from a clean tenant/user universe.
    jest.clearAllMocks();
    await dataSource.query('TRUNCATE TABLE tenants CASCADE');
    await dataSource.query('TRUNCATE TABLE users CASCADE');
  });

  const getMe = (token?: string, tenantId?: string) => {
    let req = request(app.getHttpServer()).get('/api/v1/users/me');
    if (token) {
      req = req.set('Authorization', `Bearer ${token}`);
    }
    if (tenantId) {
      req = req.set('x-tenant-id', tenantId);
    }
    return req;
  };

  const OAUTH_STATE_COOKIE = 'oauth_state';

  // Reads one cookie name from a `Set-Cookie` response header (array of
  // "name=value; Attributes" strings). Returns null when absent.
  const extractCookieValue = (
    setCookie: string[] | undefined,
    name: string,
  ): string | null => {
    if (!setCookie) return null;
    for (const raw of setCookie) {
      const cookie = raw.split(';')[0];
      if (!cookie) continue;
      const separatorIndex = cookie.indexOf('=');
      if (separatorIndex === -1) continue;
      const cookieName = cookie.slice(0, separatorIndex).trim();
      if (cookieName !== name) continue;
      const value = cookie.slice(separatorIndex + 1).trim();
      return value.length > 0 ? value : null;
    }
    return null;
  };

  // Starts an OAuth login: GET /auth/login persists the anti-CSRF state and
  // binds it to the browser via the httpOnly `oauth_state` cookie. Returns the
  // bound state so the callback request can echo it.
  const performOAuthLogin = async (): Promise<string> => {
    const login = await request(app.getHttpServer())
      .get('/api/v1/auth/login')
      .redirects(0)
      .expect(302);

    const state = extractCookieValue(
      login.headers['set-cookie'] as string[] | undefined,
      OAUTH_STATE_COOKIE,
    );
    expect(state).not.toBeNull();
    return state as string;
  };

  // Calls the OAuth callback with the given state both in the query and in the
  // browser cookie (coherent pair). Redirects are not followed so the raw 302
  // (or 400) can be asserted.
  const performOAuthCallback = (state: string): request.Test =>
    request(app.getHttpServer())
      .get('/api/v1/auth/oauth/callback')
      .query({ code: 'oauth-code', state })
      .set('Cookie', `oauth_state=${state}`)
      .redirects(0);

  // Runs the full OAuth callback + one-time exchange flow against a mocked
  // OAuth provider profile and returns the resulting AuthResult. Requires a
  // live PostgreSQL (tenant/user/outbox writes) and Redis (refresh token store
  // and one-time exchange code).
  const authenticateViaOAuth = async (
    profile: OAuthProfile,
  ): Promise<AuthResult> => {
    oauthClient.exchangeCode.mockResolvedValueOnce({
      accessToken: 'access-token',
    });
    oauthClient.getUserProfile.mockResolvedValueOnce(profile);

    const state = await performOAuthLogin();
    const callback = await performOAuthCallback(state).expect(302);

    const location = new URL(callback.headers.location as string);
    const exchangeCode = location.searchParams.get('code');
    expect(exchangeCode).not.toBeNull();

    const exchanged = await request(app.getHttpServer())
      .post('/api/v1/auth/exchange')
      .send({ code: exchangeCode })
      .expect(201);

    return exchanged.body as AuthResult;
  };

  it('accepte le JWT de tenant-a avec le bon header (200)', async () => {
    const res = await getMe(tokenA, TENANT_UUID_A);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 'user-a',
      tenantId: TENANT_UUID_A,
      email: 'user-a@acme.test',
      role: 'member',
    });
  });

  it('rejette le JWT de tenant-a pour tenant-b (401)', async () => {
    const res = await getMe(tokenA, TENANT_UUID_B);

    expect(res.status).toBe(401);
  });

  it('exige le header x-tenant-id (401)', async () => {
    const res = await getMe(tokenA);

    expect(res.status).toBe(401);
  });

  it('exige un JWT valide (401)', async () => {
    const res = await getMe(undefined, TENANT_UUID_A);

    expect(res.status).toBe(401);
  });

  it('non-fusion : même slug issu de domaines différents → 2 tenants distincts', async () => {
    const resultA = await authenticateViaOAuth({
      email: 'john@acme.com',
      displayName: 'John Acme',
      externalId: 'ext-acme',
    });
    const resultB = await authenticateViaOAuth({
      email: 'john@gmail.com',
      displayName: 'John Gmail',
      externalId: 'ext-gmail',
    });

    expect(resultA.user.tenantId).not.toBe(resultB.user.tenantId);
    // Both users own their own tenant: nobody was absorbed as a `member` of
    // the other domain's tenant (anti-squatting).
    expect(resultA.user.role).toBe('owner');
    expect(resultB.user.role).toBe('owner');

    const tenants = await dataSource.query(
      `SELECT slug, "emailDomain" FROM tenants ORDER BY "createdAt" ASC`,
    );
    expect(tenants).toHaveLength(2);
    expect(tenants[0]).toMatchObject({
      slug: 'john',
      emailDomain: 'acme.com',
    });
    expect(tenants[1]).toMatchObject({
      slug: 'john-2',
      emailDomain: 'gmail.com',
    });
  });

  it('même domaine + même slug → rejoin du même tenant', async () => {
    const first = await authenticateViaOAuth({
      email: 'jane@acme.com',
      displayName: 'Jane Acme',
      externalId: 'ext-jane',
    });
    const second = await authenticateViaOAuth({
      email: 'jane@acme.com',
      displayName: 'Jane Acme',
      externalId: 'ext-jane',
    });

    expect(second.user.tenantId).toBe(first.user.tenantId);
    expect(second.user.id).toBe(first.user.id);
    expect(first.user.role).toBe('owner');

    const count = await dataSource.query(
      `SELECT COUNT(*)::int AS count FROM tenants WHERE "emailDomain" = 'acme.com'`,
    );
    expect(count[0]?.count).toBe(1);
  });

  it('même domaine + slug différent → rejoint le tenant du domaine (pas de 500)', async () => {
    const first = await authenticateViaOAuth({
      email: 'john@acme.com',
      displayName: 'John Acme',
      externalId: 'ext-john',
    });
    const second = await authenticateViaOAuth({
      email: 'bob@acme.com',
      displayName: 'Bob Acme',
      externalId: 'ext-bob',
    });

    expect(second.user.tenantId).toBe(first.user.tenantId);
    expect(second.user.id).not.toBe(first.user.id);
    // Second local-part of the domain joins the canonical tenant as a
    // member: one tenant per domain, never a 23505 error loop.
    expect(second.user.role).toBe('member');

    const count = await dataSource.query(
      `SELECT COUNT(*)::int AS count FROM tenants WHERE "emailDomain" = 'acme.com'`,
    );
    expect(count[0]?.count).toBe(1);
  });

  it('vérifie que POST /auth/exchange reste fonctionnel après un login nominal (state validé)', async () => {
    const result = await authenticateViaOAuth({
      email: 'exchange@acme.com',
      displayName: 'Exchange Acme',
      externalId: 'ext-exchange',
    });

    expect(result.accessToken).toBeDefined();
    expect(result.refreshToken).toBeDefined();
    expect(result.user.email).toBe('exchange@acme.com');
  });

  it('rejette le callback sans paramètre state (400, avant tout échange de code)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/callback')
      .query({ code: 'oauth-code' })
      .redirects(0)
      .expect(400);

    expect(res.body.message).toBeDefined();
    expect(oauthClient.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejette un state inconnu même avec un cookie cohérent (400)', async () => {
    const res = await performOAuthCallback(randomUUID()).expect(400);

    expect(res.body.message).toBeDefined();
    expect(oauthClient.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejette le rejeu d’un state déjà consommé (400)', async () => {
    oauthClient.exchangeCode.mockResolvedValueOnce({
      accessToken: 'access-token',
    });
    oauthClient.getUserProfile.mockResolvedValueOnce({
      email: 'replay@acme.com',
      displayName: 'Replay Acme',
      externalId: 'ext-replay',
    });

    const state = await performOAuthLogin();

    // First execution: state is valid and consumed → nominal 302.
    await performOAuthCallback(state).expect(302);

    // Replaying the same state + cookie must be rejected (one-time consume).
    const replay = await performOAuthCallback(state).expect(400);
    expect(replay.body.message).toBeDefined();
  });

  it('rejette un state dont le cookie oauth_state ne correspond pas (400)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/callback')
      .query({ code: 'oauth-code', state: randomUUID() })
      // No oauth_state cookie, or a different one.
      .set('Cookie', `oauth_state=${randomUUID()}`)
      .redirects(0)
      .expect(400);

    expect(res.body.message).toBeDefined();
    expect(oauthClient.exchangeCode).not.toHaveBeenCalled();
  });
});
