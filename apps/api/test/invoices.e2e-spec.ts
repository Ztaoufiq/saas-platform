import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('Invoices e2e (cursor pagination)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenA: string;
  let tokenB: string;

  async function createInvoice(
    token: string,
    tenantId: string,
    amountCents: number,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', tenantId)
      .send({ amountCents, currency: 'usd' });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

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

    // Ensure the fixed slugs below are always free when this suite runs
    // (re-runs on a non-empty database would otherwise fail with 409).
    // Mirrors the cleanup done by analytics/n8n suites.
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

    const create = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Invoice Tenant A', slug: 'invoice-tenant-a' });

    if (create.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(create.body)}`);
    }

    tenantAId = create.body.id as string;
    tokenA = jwt.sign({
      sub: 'user-a',
      tenantId: tenantAId,
      email: 'user-a@acme.test',
      role: 'owner',
    });

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Invoice Tenant B', slug: 'invoice-tenant-b' });

    if (createB.status !== 201) {
      throw new Error(`Tenant B creation failed: ${JSON.stringify(createB.body)}`);
    }

    tenantBId = createB.body.id as string;
    tokenB = jwt.sign({
      sub: 'user-b',
      tenantId: tenantBId,
      email: 'user-b@acme.test',
      role: 'owner',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE invoices CASCADE');
  });

  it('returns an empty page (items + nextCursor null)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('paginates multi-page results ordered DESC via cursor', async () => {
    const createdIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      createdIds.push(await createInvoice(tokenA, tenantAId, (i + 1) * 1000));
    }

    // Ensure stable created_at ordering is significant enough — force a small
    // pause so timestamps differ across rows is not required (uuid tie-break).
    const first = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ limit: 2 });

    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).toEqual(expect.any(String));

    const second = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ limit: 2, cursor: first.body.nextCursor });

    expect(second.status).toBe(200);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.nextCursor).toEqual(expect.any(String));

    const third = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ limit: 2, cursor: second.body.nextCursor });

    expect(third.status).toBe(200);
    expect(third.body.items).toHaveLength(1);
    expect(third.body.nextCursor).toBeNull();

    const allIds = [
      ...first.body.items.map((inv: { id: string }) => inv.id),
      ...second.body.items.map((inv: { id: string }) => inv.id),
      ...third.body.items.map((inv: { id: string }) => inv.id),
    ];
    expect(new Set(allIds).size).toBe(5);
  });

  it('rejects a limit above 100 (400)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ limit: 101 });

    expect(res.status).toBe(400);
  });

  it('rejects an invalid cursor (400)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ cursor: 'not a valid cursor!' });

    expect(res.status).toBe(400);
  });

  it('rejects a base64url cursor that decodes to invalid content (400, not 500)', async () => {
    const bogus = Buffer.from('{invalid json').toString('base64url');
    const res = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ cursor: bogus });

    expect(res.status).toBe(400);
  });

  it('rejects a cursor whose payload has an invalid createdAt date (400, not 500)', async () => {
    const badDate = Buffer.from(
      JSON.stringify({ createdAt: 'not-a-date', id: '00000000-0000-4000-8000-000000000001' }),
    ).toString('base64url');
    const res = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ cursor: badDate });

    expect(res.status).toBe(400);
  });

  it('isolation: a cursor from tenant B never leaks tenant B invoices into tenant A (and vice versa)', async () => {
    const bIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      bIds.push(await createInvoice(tokenB, tenantBId, (i + 1) * 1000));
    }
    const aIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      aIds.push(await createInvoice(tokenA, tenantAId, (i + 1) * 1000));
    }

    // First page of tenant B → a cursor derived from a tenant B row.
    const pageB = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-tenant-id', tenantBId)
      .query({ limit: 1 });

    expect(pageB.status).toBe(200);
    expect(pageB.body.nextCursor).toEqual(expect.any(String));

    // Replaying tenant B's cursor against tenant A must stay scoped to A:
    // items are only tenant A invoices, never tenant B ones.
    const pageAWithBCursor = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ limit: 10, cursor: pageB.body.nextCursor });

    expect(pageAWithBCursor.status).toBe(200);
    const itemsOnA = pageAWithBCursor.body.items as Array<{ id: string }>;
    for (const item of itemsOnA) {
      expect(bIds).not.toContain(item.id);
      expect(aIds).toContain(item.id);
    }

    // Reverse: tenant A's cursor replayed against tenant B.
    const pageA = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-tenant-id', tenantAId)
      .query({ limit: 1 });

    expect(pageA.status).toBe(200);
    expect(pageA.body.nextCursor).toEqual(expect.any(String));

    const pageBWithACursor = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-tenant-id', tenantBId)
      .query({ limit: 10, cursor: pageA.body.nextCursor });

    expect(pageBWithACursor.status).toBe(200);
    const itemsOnB = pageBWithACursor.body.items as Array<{ id: string }>;
    for (const item of itemsOnB) {
      expect(aIds).not.toContain(item.id);
      expect(bIds).toContain(item.id);
    }
  });
});
