import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import {
  UserEntity,
  UserRoleColumn,
} from '../src/infra/persistence/typeorm/user.entity';

describe('Analytics e2e', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenOwnerA: string;
  let tokenAdminA: string;
  let tokenMemberA: string;
  let tokenPlatformAdmin: string;
  let tokenB: string;

  const ownerA = {
    id: '00000000-0000-4000-8000-000000000101',
    email: 'owner-analytics@acme.test',
  };
  const adminA = {
    id: '00000000-0000-4000-8000-000000000102',
    email: 'admin-analytics@acme.test',
  };
  const memberA = {
    id: '00000000-0000-4000-8000-000000000103',
    email: 'member-analytics@acme.test',
  };

  async function seedUsers(): Promise<void> {
    const usersRepo = dataSource.getRepository(UserEntity);
    await usersRepo.save([
      usersRepo.create({
        id: ownerA.id,
        tenantId: tenantAId,
        email: ownerA.email,
        displayName: 'Owner Analytics',
        role: UserRoleColumn.Owner,
      }),
      usersRepo.create({
        id: adminA.id,
        tenantId: tenantAId,
        email: adminA.email,
        displayName: 'Admin Analytics',
        role: UserRoleColumn.Admin,
      }),
      usersRepo.create({
        id: memberA.id,
        tenantId: tenantAId,
        email: memberA.email,
        displayName: 'Member Analytics',
        role: UserRoleColumn.Member,
      }),
    ]);
  }

  async function createProject(
    token: string,
    tenantId: string,
    name: string,
    slug: string,
  ): Promise<void> {
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', tenantId)
      .send({ name, slug });
  }

  async function createInvoice(
    token: string,
    tenantId: string,
    amountCents: number,
  ): Promise<void> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', tenantId)
      .send({ amountCents, currency: 'usd' });
    expect(res.status).toBe(201);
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

    // Clean up any leftover data from previous runs
    await dataSource.query('TRUNCATE TABLE projects CASCADE');
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await dataSource.query('TRUNCATE TABLE tenants CASCADE');

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    jwt = new JwtService({ secret });

    const onboardingToken = jwt.sign({
      sub: 'onboarding-analytics',
      tenantId: 'tenant-a-analytics',
      email: 'onboarding-analytics@acme.test',
      role: 'member',
    });

    const createA = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Analytics Tenant A', slug: 'analytics-tenant-a' });

    if (createA.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(createA.body)}`);
    }

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Analytics Tenant B', slug: 'analytics-tenant-b' });

    if (createB.status !== 201) {
      throw new Error(`Tenant B creation failed: ${JSON.stringify(createB.body)}`);
    }

    tenantAId = createA.body.id as string;
    tenantBId = createB.body.id as string;

    const sign = (sub: string, tenantId: string, role: string) =>
      jwt.sign({ sub, tenantId, email: `${sub}@acme.test`, role });

    tokenOwnerA = sign(ownerA.id, tenantAId, 'owner');
    tokenAdminA = sign(adminA.id, tenantAId, 'admin');
    tokenMemberA = sign(memberA.id, tenantAId, 'member');
    tokenB = sign('user-b-analytics', tenantBId, 'owner');
    tokenPlatformAdmin = jwt.sign({
      sub: 'platform-admin-analytics',
      tenantId: tenantAId,
      email: 'admin-platform@acme.test',
      role: 'member',
    });

    await seedUsers();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await dataSource.query('TRUNCATE TABLE projects CASCADE');
    await seedUsers();
  });

  describe('GET /analytics/tenant', () => {
    it('returns 200 with tenant metrics', async () => {
      await createProject(tokenOwnerA, tenantAId, 'Test Project', 'analytics-test-proj');

      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/tenant')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        tenantId: tenantAId,
        tenantName: expect.any(String),
        userCount: 3,
        projectCount: 1,
        invoiceCount: 0,
        totalRevenueCents: 0,
        activeSubscription: false,
      });
    });

    it('returns tenant-scoped data (isolation)', async () => {
      await createProject(tokenOwnerA, tenantAId, 'Tenant A Project', 'tenant-a-proj');
      await createProject(tokenB, tenantBId, 'Tenant B Project 1', 'tenant-b-proj-1');
      await createProject(tokenB, tenantBId, 'Tenant B Project 2', 'tenant-b-proj-2');

      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/tenant')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body.projectCount).toBe(1);
    });
  });

  describe('GET /analytics/overview', () => {
    it('returns 403 for a tenant owner (tenant role is not a platform role)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: 'Analytics.FORBIDDEN' });
    });

    it('returns 403 for a tenant admin (tenant role is not a platform role)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${tokenAdminA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: 'Analytics.FORBIDDEN' });
    });

    it('returns 403 for member role', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${tokenMemberA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: 'Analytics.FORBIDDEN' });
    });

    it('returns 200 with platform overview for an allowlisted platform admin', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${tokenPlatformAdmin}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        totalTenants: expect.any(Number),
        totalUsers: expect.any(Number),
        totalProjects: expect.any(Number),
        totalInvoices: expect.any(Number),
        totalRevenueCents: expect.any(Number),
        activeSubscriptions: expect.any(Number),
      });
    });
  });

  describe('GET /analytics/activity', () => {
    it('returns 200 with tenant activity data', async () => {
      await createProject(tokenOwnerA, tenantAId, 'Activity Proj', 'activity-proj');

      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/activity')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        recentProjects: expect.any(Array),
        recentUsers: expect.any(Array),
        auditBreakdown: expect.any(Array),
        totalAuditLogs: expect.any(Number),
      });
    });

    it('respects the limit query parameter', async () => {
      for (let i = 0; i < 5; i++) {
        await createProject(
          tokenOwnerA,
          tenantAId,
          `Project ${i + 1}`,
          `limit-proj-${i + 1}`,
        );
      }

      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/activity?limit=2')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body.recentProjects.length).toBeLessThanOrEqual(2);
      expect(res.body.recentUsers.length).toBeLessThanOrEqual(2);
    });
  });

  describe('GET /analytics/trends', () => {
    it('returns 200 with trend data', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/trends')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        projects: expect.any(Array),
        users: expect.any(Array),
        invoices: expect.any(Array),
        revenue: expect.any(Array),
      });
    });

    it('respects the days query parameter', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/trends?days=7')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      expect(res.body.projects).toHaveLength(7);
      expect(res.body.users).toHaveLength(7);
      expect(res.body.invoices).toHaveLength(7);
      expect(res.body.revenue).toHaveLength(7);
    });

    it('each trend point has date and count fields', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/trends?days=3')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      for (const key of ['projects', 'users', 'invoices', 'revenue']) {
        for (const point of res.body[key]) {
          expect(point).toHaveProperty('date');
          expect(point).toHaveProperty('count');
          expect(typeof point.date).toBe('string');
          expect(typeof point.count).toBe('number');
        }
      }
    });

    it('reflects created invoices in the invoices trend (SQL column fix)', async () => {
      await createInvoice(tokenOwnerA, tenantAId, 5000);

      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/trends?days=30')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(200);
      const invoicesTotal = (
        res.body.invoices as Array<{ count: number }>
      ).reduce((sum: number, point: { count: number }) => sum + point.count, 0);
      expect(invoicesTotal).toBeGreaterThan(0);
    });
  });

  describe('Authentication & authorization', () => {
    it('returns 401 without token on any analytics endpoint', async () => {
      const endpoints = [
        '/api/v1/analytics/tenant',
        '/api/v1/analytics/overview',
        '/api/v1/analytics/activity',
        '/api/v1/analytics/trends',
      ];

      for (const endpoint of endpoints) {
        const res = await request(app.getHttpServer())
          .get(endpoint)
          .set('x-tenant-id', tenantAId);

        expect(res.status).toBe(401);
      }
    });

    it('returns 401 with wrong tenant header', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/tenant')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('x-tenant-id', tenantBId);

      expect(res.status).toBe(401);
    });

    it('returns 403 with member token for overview endpoint', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${tokenMemberA}`)
        .set('x-tenant-id', tenantAId);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: 'Analytics.FORBIDDEN' });
    });
  });
});
