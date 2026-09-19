import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('Tenants e2e (tenant-create)', () => {
  const TENANT_A = '11111111-1111-4111-8111-111111111111';
  const TENANT_B = '22222222-2222-4222-8222-222222222222';

  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let onboardingToken: string;

  beforeAll(async () => {
    jest.setTimeout(30_000);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = app.get(DataSource);

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    jwt = new JwtService({ secret });

    // JWT « onboarding » : l'utilisateur n'a pas encore de tenant.
    onboardingToken = jwt.sign({
      sub: 'user-a',
      tenantId: TENANT_A,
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
    await dataSource.query('TRUNCATE TABLE tenants CASCADE');
  });

  it('crée un tenant (201) et le récupère par id (200)', async () => {
    const create = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Acme Corp', slug: 'acme' });

    expect(create.status).toBe(201);
    expect(create.body).toMatchObject({
      name: 'Acme Corp',
      slug: 'acme',
    });
    expect(create.body.id).toEqual(expect.any(String));
    expect(create.body.createdAt).toEqual(expect.any(String));

    // Le GET vérifie `user.tenantId === id` : signer un JWT « cible » avec le
    // tenantId du tenant créé pour obtenir le 200.
    const tenantToken = jwt.sign({
      sub: 'user-b',
      tenantId: create.body.id,
      email: 'user-b@acme.test',
      role: 'member',
    });

    const get = await request(app.getHttpServer())
      .get(`/api/v1/tenants/${create.body.id}`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .set('x-tenant-id', create.body.id);

    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({
      id: create.body.id,
      name: 'Acme Corp',
      slug: 'acme',
    });
    expect(get.body.createdAt).toEqual(expect.any(String));
  });

  it('refuse un slug déjà utilisé (409 Tenant.CONFLICT)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Acme Corp', slug: 'acme' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Acme 2', slug: 'acme' });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'Tenant.CONFLICT' });
  });

  it('rejette un slug invalide (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Acme Corp', slug: 'INVALID_SLUG!' });

    expect(res.status).toBe(400);
  });

  it('isolation : x-tenant-id différent du JWT → 401 (TenantGuard)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/tenants/${TENANT_A}`)
      .set('Authorization', `Bearer ${onboardingToken}`)
      .set('x-tenant-id', TENANT_B);

    expect(res.status).toBe(401);
  });

  it('isolation : sans JWT mais avec x-tenant-id valide → 401 (fail-closed)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/tenants/${TENANT_A}`)
      .set('x-tenant-id', TENANT_A);

    expect(res.status).toBe(401);
  });

  it('rejette un x-tenant-id qui n’est pas un uuid v4 → 400', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/tenants/${TENANT_A}`)
      .set('Authorization', `Bearer ${onboardingToken}`)
      .set('x-tenant-id', 'tenant-a');

    expect(res.status).toBe(400);
  });

  it('isolation : id ≠ tenantId du JWT avec x-tenant-id correct → 404', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/tenants/${TENANT_B}`)
      .set('Authorization', `Bearer ${onboardingToken}`)
      .set('x-tenant-id', TENANT_A);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'Tenant.NOT_FOUND' });
  });

  it('exige un JWT valide (401)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .send({ name: 'Acme Corp', slug: 'acme' });

    expect(res.status).toBe(401);
  });
});
