import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { setupSwagger } from '../src/common/swagger';

describe('App e2e (sans base de données)', () => {
  let app: INestApplication;
  let token: string;
  const originalOAuthClientId = process.env.OAUTH_CLIENT_ID;

  beforeAll(async () => {
    // Force OAuth as unconfigured before the module is initialized: dotenv
    // never overrides variables already present in process.env, so this
    // empty value wins even if apps/api/.env declares OAUTH_CLIENT_ID.
    process.env.OAUTH_CLIENT_ID = '';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    setupSwagger(app, 'v1');
    await app.init();

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    const jwt = new JwtService({ secret });
    token = jwt.sign({
      sub: 'user-a',
      tenantId: 'tenant-a',
      email: 'user-a@acme.test',
      role: 'member',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (originalOAuthClientId === undefined) {
      delete process.env.OAUTH_CLIENT_ID;
    } else {
      process.env.OAUTH_CLIENT_ID = originalOAuthClientId;
    }
  });

  it('valide le payload du tenant (400 si invalide)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'x', slug: 'INVALID_SLUG!' });

    expect(res.status).toBe(400);
  });

  it('exige une authentification sur les routes protégées (401)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/users/me');

    expect(res.status).toBe(401);
  });

  it('renvoie 503 sur GET /auth/login quand OAuth2 n’est pas configuré', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/login');

    expect(res.status).toBe(503);
    expect(res.body.message).toContain(
      "OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide",
    );
  });

  it('retourne 404 JSON sur une route inconnue', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/inconnu');
    expect(res.status).toBe(404);
  });

  it('expose la doc Swagger', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs');
    expect(res.status).toBe(200);
  });

  it('documente le header global x-tenant-id dans Swagger', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json');
    expect(res.status).toBe(200);

    const operations = Object.values(res.body.paths as Record<string, unknown>)
      .flatMap((path) => Object.values(path as Record<string, unknown>))
      .filter(
        (operation) => typeof operation === 'object' && operation !== null,
      ) as Array<{ parameters?: { name: string; in: string; required?: boolean }[] }>;

    const tenantParams = operations.flatMap(
      (operation) => operation.parameters ?? [],
    );

    expect(tenantParams.length).toBeGreaterThan(0);
    const tenantParam = tenantParams.find(
      (parameter) => parameter.name === 'x-tenant-id',
    );
    expect(tenantParam).toMatchObject({
      in: 'header',
      required: false,
    });
  });
});
