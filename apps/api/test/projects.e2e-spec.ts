import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('Projects e2e (projects-crud)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenA: string;
  let tokenB: string;

  const basePayload = {
    name: 'Website redesign',
    slug: 'website-redesign',
    description: 'Refonte du site vitrine',
  };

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
    const onboardingToken = jwt.sign({
      sub: 'onboarding',
      tenantId: 'tenant-a',
      email: 'onboarding@acme.test',
      role: 'member',
    });

    // La colonne projects.tenantId est un uuid PostgreSQL : créer de vrais
    // tenants pour disposer de tenantId au format uuid.
    const createA = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Project Tenant A', slug: 'project-tenant-a' });

    if (createA.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(createA.body)}`);
    }

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Project Tenant B', slug: 'project-tenant-b' });

    if (createB.status !== 201) {
      throw new Error(`Tenant B creation failed: ${JSON.stringify(createB.body)}`);
    }

    tenantAId = createA.body.id as string;
    tenantBId = createB.body.id as string;

    const sign = (sub: string, tenantId: string) =>
      jwt.sign({ sub, tenantId, email: `${sub}@acme.test`, role: 'member' });

    tokenA = sign('user-a', tenantAId);
    tokenB = sign('user-b', tenantBId);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // Ne truncater QUE projects : les tenants créés en beforeAll doivent rester.
  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE projects CASCADE');
  });

  it('crée un projet (201) et le récupère par id (200)', async () => {
    const create = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload);

    expect(create.status).toBe(201);
    expect(create.body).toMatchObject(basePayload);
    expect(create.body.id).toEqual(expect.any(String));
    expect(create.body.createdAt).toEqual(expect.any(String));
    expect(create.body.updatedAt).toEqual(expect.any(String));
    expect(create.body.version).toBeUndefined();
    expect(create.body.domainEvents).toBeUndefined();

    const get = await request(app.getHttpServer())
      .get(`/api/v1/projects/${create.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({ id: create.body.id, ...basePayload });
  });

  it('liste les projets (200) : vide puis un élément après création', async () => {
    const empty = await request(app.getHttpServer())
      .get('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(empty.status).toBe(200);
    expect(empty.body.items).toEqual([]);

    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const list = await request(app.getHttpServer())
      .get('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject(basePayload);
  });

  it('refuse un slug dupliqué dans le même tenant (409 Project.CONFLICT)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ name: 'Other project', slug: 'website-redesign' });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'Project.CONFLICT' });
  });

  it('autorise le même slug dans un autre tenant (isolation positive)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-tenant-id', tenantBId)
      .send(basePayload);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ slug: 'website-redesign' });
  });

  it('isolation : un projet du tenant-b est invisible depuis tenant-a (404)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-tenant-id', tenantBId)
      .send(basePayload)
      .expect(201);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/projects/${created.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'Project.NOT_FOUND' });
  });

  it('rejette un slug invalide (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ name: 'Website redesign', slug: 'INVALID_SLUG!' });

    expect(res.status).toBe(400);
  });

  it('exige un JWT valide (401) et un x-tenant-id cohérent avec le JWT (401)', async () => {
    const noAuth = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .send(basePayload);

    expect(noAuth.status).toBe(401);

    const wrongTenant = await request(app.getHttpServer())
      .get('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantBId);

    expect(wrongTenant.status).toBe(401);
  });

  it('met à jour un projet (200 PATCH) et lève 404 sur id inexistant', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const patch = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${created.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ name: 'Website redesign v2', slug: 'website-redesign-v2' });

    expect(patch.status).toBe(200);
    expect(patch.body).toMatchObject({
      id: created.body.id,
      name: 'Website redesign v2',
      slug: 'website-redesign-v2',
      description: basePayload.description,
    });

    const missing = await request(app.getHttpServer())
      .patch('/api/v1/projects/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ name: 'Nope' });

    expect(missing.status).toBe(404);
  });

  it('refuse un PATCH vers un slug déjà pris par un autre projet du tenant (409)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const second = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ name: 'Mobile app', slug: 'mobile-app' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${second.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ slug: basePayload.slug });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'Project.CONFLICT' });
  });

  it('efface la description avec description: null (200)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const patch = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${created.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send({ description: null });

    expect(patch.status).toBe(200);
    expect(patch.body).toMatchObject({ id: created.body.id, description: null });
  });

  it('supprime un projet (204) et lève 404 sur id inexistant', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const del = await request(app.getHttpServer())
      .delete(`/api/v1/projects/${created.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(del.status).toBe(204);

    const missing = await request(app.getHttpServer())
      .delete('/api/v1/projects/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(missing.status).toBe(404);
  });
});
