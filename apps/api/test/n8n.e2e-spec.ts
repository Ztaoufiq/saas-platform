import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { N8N_HTTP_CLIENT } from '../src/infra/n8n/n8n-workflow.gateway';

describe('n8n workflows e2e', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenOwnerA: string;
  let tokenOwnerB: string;
  let tokenMemberA: string;

  const basePayload = {
    name: 'Audit notifications',
    n8nWorkflowId: 'wf_abc123',
    webhookUrl: 'https://n8n.example.com/webhook/abc123',
    eventType: 'user.registered',
  };

  beforeAll(async () => {
    jest.setTimeout(30_000);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(N8N_HTTP_CLIENT)
      .useValue({
        post: async () => ({ data: { executionId: 'exec-1' }, status: 200 }),
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = app.get(DataSource);

    await dataSource.query('TRUNCATE TABLE workflows CASCADE');
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await dataSource.query('TRUNCATE TABLE tenants CASCADE');

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    jwt = new JwtService({ secret });

    const onboardingToken = jwt.sign({
      sub: 'onboarding',
      tenantId: 'tenant-a',
      email: 'onboarding@acme.test',
      role: 'member',
    });

    const createA = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'n8n Tenant A', slug: 'n8n-tenant-a' });

    if (createA.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(createA.body)}`);
    }

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'n8n Tenant B', slug: 'n8n-tenant-b' });

    if (createB.status !== 201) {
      throw new Error(`Tenant B creation failed: ${JSON.stringify(createB.body)}`);
    }

    tenantAId = createA.body.id as string;
    tenantBId = createB.body.id as string;

    const sign = (sub: string, tenantId: string, role: string) =>
      jwt.sign({ sub, tenantId, email: `${sub}@acme.test`, role });

    tokenOwnerA = sign('user-a', tenantAId, 'owner');
    tokenOwnerB = sign('user-b', tenantBId, 'owner');
    tokenMemberA = sign('user-member-a', tenantAId, 'member');
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE workflows CASCADE');
  });

  it('creates a workflow (201)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: basePayload.name,
      n8nWorkflowId: basePayload.n8nWorkflowId,
      webhookUrl: basePayload.webhookUrl,
      eventType: basePayload.eventType,
      isActive: true,
    });
    expect(res.body.id).toEqual(expect.any(String));
    expect(res.body.tenantId).toBe(tenantAId);
    expect(res.body.createdAt).toEqual(expect.any(String));
    expect(res.body.updatedAt).toEqual(expect.any(String));
  });

  it('lists workflows (200)', async () => {
    const empty = await request(app.getHttpServer())
      .get('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(empty.status).toBe(200);
    expect(empty.body.items).toEqual([]);

    await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const list = await request(app.getHttpServer())
      .get('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ name: basePayload.name });
  });

  it('toggles a workflow (200)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const toggle = await request(app.getHttpServer())
      .patch(`/api/v1/n8n/workflows/${created.body.id}/toggle`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(toggle.status).toBe(200);
    expect(toggle.body.isActive).toBe(false);

    const toggleBack = await request(app.getHttpServer())
      .patch(`/api/v1/n8n/workflows/${created.body.id}/toggle`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(toggleBack.status).toBe(200);
    expect(toggleBack.body.isActive).toBe(true);
  });

  it('triggers an active workflow (200)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    const res = await request(app.getHttpServer())
      .post(`/api/v1/n8n/workflows/${created.body.id}/trigger`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ payload: { userId: 'user-1' } });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, executionId: 'exec-1' });
  });

  it('rejects trigger on an inactive workflow (403)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload)
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/n8n/workflows/${created.body.id}/toggle`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .expect(200);

    const res = await request(app.getHttpServer())
      .post(`/api/v1/n8n/workflows/${created.body.id}/trigger`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ payload: {} });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'N8N_WORKFLOW.FORBIDDEN' });
  });

  it('rejects trigger on non-existent workflow (404)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows/00000000-0000-4000-8000-000000000000/trigger')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ payload: {} });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'N8N_WORKFLOW.NOT_FOUND' });
  });

  it('rejects toggle on non-existent workflow (404)', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/n8n/workflows/00000000-0000-4000-8000-000000000000/toggle')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'N8N_WORKFLOW.NOT_FOUND' });
  });

  it('rejects the management routes with a member token (403)', async () => {
    const create = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send(basePayload);

    expect(create.status).toBe(403);

    const list = await request(app.getHttpServer())
      .get('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.status).toBe(403);

    const trigger = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows/00000000-0000-4000-8000-000000000000/trigger')
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send({ payload: {} });

    expect(trigger.status).toBe(403);
  });

  it('requires JWT (401) and matching tenant (401)', async () => {
    const noAuth = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .send(basePayload);

    expect(noAuth.status).toBe(401);

    const wrongTenant = await request(app.getHttpServer())
      .get('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantBId);

    expect(wrongTenant.status).toBe(401);
  });

  it('isolation: workflows of tenant-b are invisible from tenant-a', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .set('x-tenant-id', tenantBId)
      .send(basePayload)
      .expect(201);

    const listA = await request(app.getHttpServer())
      .get('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(listA.status).toBe(200);
    expect(listA.body.items).toEqual([]);
  });

  it('rejects invalid URL in webhookUrl (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ ...basePayload, webhookUrl: 'not-a-url' });

    expect(res.status).toBe(400);
  });

  it('rejects loopback and private webhookUrl targets (400)', async () => {
    for (const webhookUrl of [
      'https://localhost:8080/webhook',
      'https://127.0.0.1/webhook',
      'https://192.168.1.10/webhook',
    ]) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/n8n/workflows')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId)
        .send({ ...basePayload, webhookUrl });

      expect(res.status).toBe(400);
    }
  });

  it('rejects missing required fields (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ name: 'test' });

    expect(res.status).toBe(400);
  });

  it('rejects an unknown eventType (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/n8n/workflows')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ ...basePayload, eventType: 'unknown.event' });

    expect(res.status).toBe(400);
  });

  it('accepts the n8n webhook callback (200)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/n8n/webhooks/n8n')
      .set('x-webhook-secret', 'anything')
      .send({ executionId: 'exec-1' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });
  });
});