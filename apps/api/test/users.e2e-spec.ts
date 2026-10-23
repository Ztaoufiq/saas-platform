import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { QUEUES } from '@saas/shared';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import {
  UserEntity,
  UserRoleColumn,
} from '../src/infra/persistence/typeorm/user.entity';

async function completedJobCount(
  queue: Queue,
  name: string,
  predicate: (data: Record<string, unknown>) => boolean,
): Promise<number> {
  const jobs = await queue.getCompleted(0, 200);
  return jobs.filter((job) => job.name === name && predicate(job.data)).length;
}

async function waitForCompletedJobCount(
  queue: Queue,
  name: string,
  predicate: (data: Record<string, unknown>) => boolean,
  expected: number,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await completedJobCount(queue, name, predicate)) >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(
    `Job "${name}" did not reach ${expected} completed within ${timeoutMs}ms`,
  );
}

function expectNoInternalFields(body: Record<string, unknown>): void {
  expect(body).not.toHaveProperty('version');
  expect(body).not.toHaveProperty('updatedAt');
  expect(body).not.toHaveProperty('domainEvents');
}

describe('Users e2e (members management)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let tokenOwnerA: string;
  let tokenAdminA: string;
  let tokenMemberA: string;
  let tokenB: string;

  const ownerA = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'owner-a@acme.test',
  };
  const adminA = {
    id: '00000000-0000-4000-8000-000000000004',
    email: 'admin-a@acme.test',
  };
  const memberA = {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'member-a@acme.test',
  };
  const memberB = {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'member-b@acme.test',
  };

  async function seedUsers(): Promise<void> {
    const usersRepo = dataSource.getRepository(UserEntity);
    await usersRepo.save([
      usersRepo.create({
        id: ownerA.id,
        tenantId: tenantAId,
        email: ownerA.email,
        displayName: 'Owner A',
        role: UserRoleColumn.Owner,
      }),
      usersRepo.create({
        id: adminA.id,
        tenantId: tenantAId,
        email: adminA.email,
        displayName: 'Admin A',
        role: UserRoleColumn.Admin,
      }),
      usersRepo.create({
        id: memberA.id,
        tenantId: tenantAId,
        email: memberA.email,
        displayName: 'Member A',
        role: UserRoleColumn.Member,
      }),
      usersRepo.create({
        id: memberB.id,
        tenantId: tenantBId,
        email: memberB.email,
        displayName: 'Member B',
        role: UserRoleColumn.Member,
      }),
    ]);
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

    const createA = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Users Tenant A', slug: 'users-tenant-a' });

    if (createA.status !== 201) {
      throw new Error(`Tenant A creation failed: ${JSON.stringify(createA.body)}`);
    }

    const createB = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Users Tenant B', slug: 'users-tenant-b' });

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
    tokenB = sign('owner-b', tenantBId, 'owner');

    await seedUsers();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // Ne truncater QUE users : les tenants créés en beforeAll doivent rester.
  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await seedUsers();
  });

  it('liste les membres (200) : uniquement ceux du tenant A', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);
    for (const item of res.body.items) {
      expectNoInternalFields(item as Record<string, unknown>);
    }
    const emails = res.body.items.map((user: { email: string }) => user.email);
    expect(emails).toEqual(
      expect.arrayContaining([ownerA.email, adminA.email, memberA.email]),
    );
    expect(emails).not.toContain(memberB.email);
  });

  it('modifie le rôle d’un membre (200 PATCH) quand l’acteur est owner', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: memberA.id, role: 'admin' });
    expectNoInternalFields(res.body as Record<string, unknown>);
  });

  it('modifie le rôle d’un membre (200 PATCH) quand l’acteur est admin', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: memberA.id, role: 'member' });
  });

  it('PATCH avec le même rôle est idempotent (aucune nouvelle version)', async () => {
    const usersRepo = dataSource.getRepository(UserEntity);
    const before = await usersRepo.findOneByOrFail({
      id: memberA.id,
      tenantId: tenantAId,
    });

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: memberA.id, role: 'member' });

    const after = await usersRepo.findOneByOrFail({
      id: memberA.id,
      tenantId: tenantAId,
    });
    expect(after.version).toBe(before.version);
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it('refuse qu’un admin attribue le rôle owner à un membre (403)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'owner' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('refuse la modification du rôle par un membre (403 User.FORBIDDEN)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('refuse que l’acteur modifie son propre rôle (403)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('refuse qu’un admin modifie un owner (403)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'member' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('rejette un rôle invalide (400)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'superadmin' });

    expect(res.status).toBe(400);
  });

  it('supprime un membre (204 DELETE) quand l’acteur est owner', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(204);

    const list = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.body.items).toHaveLength(2);
    const ids = list.body.items.map((user: { id: string }) => user.id);
    expect(ids).toContain(ownerA.id);
    expect(ids).toContain(adminA.id);
    expect(ids).not.toContain(memberA.id);
  });

  it('refuse que l’acteur se supprime lui-même (403 User.FORBIDDEN)', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('supprime un membre (204 DELETE) quand l’acteur est admin', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(204);

    const list = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(list.body.items).toHaveLength(2);
    const ids = list.body.items.map((user: { id: string }) => user.id);
    expect(ids).toContain(ownerA.id);
    expect(ids).toContain(adminA.id);
    expect(ids).not.toContain(memberA.id);
  });

  it('refuse qu’un admin supprime un owner (403)', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${ownerA.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('renvoie 404 si la cible PATCH n’existe pas dans le tenant', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/users/99999999-9999-4999-8999-999999999999')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'User.NOT_FOUND' });
  });

  it('isolation : un membre d’un autre tenant est introuvable (404)', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/users/${memberB.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'User.NOT_FOUND' });
  });

  it('exige un JWT valide (401)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/users');

    expect(res.status).toBe(401);
  });

  it('invite un membre (200 POST /users/:id/invite) et traite le job email', async () => {
    const emailQueue = app.get<Queue>(getQueueToken(QUEUES.EMAIL), {
      strict: false,
    });
    const before = await completedJobCount(emailQueue, 'send-email', () => true);

    const res = await request(app.getHttpServer())
      .post(`/api/v1/users/${memberA.id}/invite`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: memberA.id,
      email: memberA.email,
      role: 'member',
    });
    expectNoInternalFields(res.body as Record<string, unknown>);

    await waitForCompletedJobCount(
      emailQueue,
      'send-email',
      () => true,
      before + 1,
    );
  });

  it('refuse l’invitation par un membre (403 User.FORBIDDEN)', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/users/${memberA.id}/invite`)
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'User.FORBIDDEN' });
  });

  it('renvoie 404 si la cible invite n’existe pas dans le tenant', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users/99999999-9999-4999-8999-999999999999/invite')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'User.NOT_FOUND' });
  });

  it('exige un JWT valide pour l’invitation (401)', async () => {
    const res = await request(app.getHttpServer()).post(
      `/api/v1/users/${memberA.id}/invite`,
    );

    expect(res.status).toBe(401);
  });

  it('émet un audit UPDATE_ROLE traité après un PATCH de rôle réussi', async () => {
    const auditQueue = app.get<Queue>(getQueueToken(QUEUES.AUDIT), {
      strict: false,
    });
    const before = await completedJobCount(
      auditQueue,
      'audit-log',
      (data) => data.action === 'UPDATE_ROLE',
    );

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${memberA.id}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .set('x-tenant-id', tenantAId)
      .send({ role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: memberA.id, role: 'admin' });

    await waitForCompletedJobCount(
      auditQueue,
      'audit-log',
      (data) => data.action === 'UPDATE_ROLE',
      before + 1,
    );
  });
});
